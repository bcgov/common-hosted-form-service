const axios = require('axios');
const config = require('config');
const express = require('express');
const request = require('supertest');

const { connect, newTag, insertUser, removeRows } = require('../common/dbFixture');
const cssService = require('../../../src/components/cssService');
const jwtService = require('../../../src/components/jwtService');
const { errorHandler } = require('../../../src/forms/common/middleware');

//
// IDIR user search requests against a real database and a local server in
// place of the CSS API. JWT signature verification and the CSS API login are
// stubbed.
//

const PREFIX = 'it-idirUsers-';
const TAG = newTag(PREFIX);
const PATH = '/cs/css/idir/users';
const CSS_PATH = `/api/v1/${config.get('serviceClient.commonServices.css.environment')}/idir/users`;
const FOUND = { data: [{ username: 'abc@idir', firstName: 'Jane', lastName: 'Li', email: 'jane@example.com' }] };

const original = { axios: cssService.axios, apiUrl: cssService.apiUrl };
const tokens = {};
let knex;
let appRequest;
let cssServer;
let cssRequests;
let cssStatus;

const search = (query, token) => {
  const req = appRequest.get(PATH).query(query);
  return token ? req.set('Authorization', `Bearer ${token}`) : req;
};

beforeAll(async () => {
  knex = connect();

  jest.spyOn(jwtService, '_verify').mockImplementation(async (token) => {
    if (!tokens[token]) throw new Error('unexpected token');
    return tokens[token];
  });

  await removeRows(knex, PREFIX);
  for (const code of ['idir', 'azureidir', 'bceid-basic']) {
    tokens[code] = (await insertUser(knex, TAG, code, code)).payload;
  }

  const cssApp = express();
  cssApp.use((req, res) => {
    cssRequests.push({ method: req.method, path: req.path, query: { ...req.query } });
    res.status(cssStatus).json(FOUND);
  });
  await new Promise((resolve) => {
    cssServer = cssApp.listen(0, '127.0.0.1', resolve);
  });
  cssService.axios = axios.create();
  cssService.apiUrl = `http://127.0.0.1:${cssServer.address().port}/api`;

  const app = express();
  app.use('/cs', require('../../../src/forms/commonServices/routes'));
  app.use(errorHandler);
  appRequest = request(app);
});

beforeEach(() => {
  cssRequests = [];
  cssStatus = 200;
});

afterAll(async () => {
  Object.assign(cssService, original);
  try {
    if (cssServer) await new Promise((resolve) => cssServer.close(resolve));
    if (knex) await removeRows(knex, TAG);
  } finally {
    jest.restoreAllMocks();
    if (knex) await knex.destroy();
  }
});

describe('GET /cs/css/idir/users', () => {
  it.each(['idir', 'azureidir'])('searches for %s users', async (token) => {
    const response = await search({ lastName: 'Li', email: '', other: 'x' }, token);

    expect(response.status).toBe(200);
    expect(response.body).toEqual(FOUND);
    expect(cssRequests).toEqual([{ method: 'GET', path: CSS_PATH, query: { lastName: 'Li' } }]);
  });

  it.each([
    ['no token', undefined, 401],
    ['an invalid token', 'unknown', 401],
    ['another login', 'bceid-basic', 403],
  ])('refuses a request with %s', async (_name, token, status) => {
    const response = await search({ lastName: 'Li' }, token);

    expect(response.status).toBe(status);
    expect(cssRequests).toEqual([]);
  });

  it('refuses an API key', async () => {
    const response = await appRequest.get(PATH).query({ lastName: 'Li' }).auth('form', 'key');

    expect(response.status).toBe(401);
    expect(cssRequests).toEqual([]);
  });

  it.each([
    ['no search term', {}],
    ['a short search term', { lastName: 'L' }],
    ['a repeated search term', { lastName: ['Li', 'Ng'] }],
  ])('refuses %s', async (_name, query) => {
    const response = await search(query, 'idir');

    expect(response.status).toBe(422);
    expect(cssRequests).toEqual([]);
  });

  it('answers 502 when the search fails', async () => {
    cssStatus = 503;

    const response = await search({ lastName: 'Li' }, 'idir');

    expect(response.status).toBe(502);
    expect(cssRequests).toHaveLength(1);
  });
});
