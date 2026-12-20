const express = require('express');
const request = require('supertest');

const controller = require('../../../../src/forms/proxy/controller');
const service = require('../../../../src/forms/proxy/service');
const { errorHandler } = require('../../../../src/forms/common/middleware');

//
// External API calls to two local servers. The lookups are stubbed; the
// outgoing requests are real.
//

const HEADERS = { 'X-API-KEY': 'word' };

let api;
let other;
let received;

const listen = (app) =>
  new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => resolve({ server, url: `http://127.0.0.1:${server.address().port}` }));
  });

const record = (name) => (req, _res, next) => {
  received.push({ name, path: req.path, key: req.headers['x-api-key'] });
  next();
};

const app = express();
app.get('/external', controller.callExternalApi);
app.use(errorHandler);

const callPath = (path) => {
  jest.spyOn(service, 'createExternalAPIUrl').mockReturnValue(`${api.url}/v1${path}`);
  return request(app).get('/external');
};

beforeAll(async () => {
  const otherApp = express();
  otherApp.use(record('other'));
  otherApp.use((_req, res) => res.json({ from: 'other' }));
  other = await listen(otherApp);

  const apiApp = express();
  apiApp.use(record('api'));
  apiApp.get('/v1/moved', (_req, res) => res.redirect('/v1/items'));
  apiApp.get('/v1/above', (_req, res) => res.redirect('/v2/items'));
  apiApp.get('/v1/elsewhere', (_req, res) => res.redirect(`${other.url}/v1/items`));
  apiApp.get('/v1/later', (_req, res) => res.redirect('/v1/elsewhere'));
  apiApp.use((_req, res) => res.json({ from: 'api' }));
  api = await listen(apiApp);
});

beforeEach(() => {
  received = [];
  jest.spyOn(service, 'readProxyHeaders').mockResolvedValue({});
  jest.spyOn(service, 'getExternalAPI').mockResolvedValue({ code: 'APPROVED', endpointUrl: `${api.url}/v1` });
  jest.spyOn(service, 'createExternalAPIHeaders').mockResolvedValue(HEADERS);
});

afterEach(() => {
  jest.restoreAllMocks();
});

afterAll(async () => {
  for (const { server } of [api, other]) await new Promise((resolve) => server.close(resolve));
});

describe('callExternalApi', () => {
  it('follows a redirect within the configured url', async () => {
    const response = await callPath('/moved');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ from: 'api' });
    expect(received).toEqual([
      { name: 'api', path: '/v1/moved', key: 'word' },
      { name: 'api', path: '/v1/items', key: 'word' },
    ]);
  });

  it.each([
    ['/above', ['/v1/above']],
    ['/elsewhere', ['/v1/elsewhere']],
    ['/later', ['/v1/later', '/v1/elsewhere']],
  ])('answers 502 for the redirect of %s', async (path, paths) => {
    const response = await callPath(path);

    expect(response.status).toBe(502);
    expect(response.body.title).toContain('External API redirected outside its configured URL.');
    expect(received).toEqual(paths.map((each) => ({ name: 'api', path: each, key: 'word' })));
  });
});
