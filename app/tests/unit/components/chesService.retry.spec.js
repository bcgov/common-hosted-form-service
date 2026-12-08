const http = require('node:http');

const mockLog = { warn: jest.fn(), error: jest.fn(), debug: jest.fn(), info: jest.fn(), verbose: jest.fn() };
jest.mock('../../../src/components/log', () => jest.fn(() => mockLog));

const mockConfig = {};
jest.mock('config', () => ({ get: (key) => mockConfig[key] }));

let server;
let baseUrl;
let calls;
let onToken;
let onChes;

const MERGE_PATH = '/ches/v1/emailMerge';
const callsTo = (path) => calls.filter((c) => c.url === path);

const listen = (srv) => new Promise((resolve) => srv.listen(0, '127.0.0.1', () => resolve(srv.address().port)));
const close = (srv) => new Promise((resolve) => srv.close(resolve));

// chesService exports an instance built from config at load, so load a fresh one per test
const loadChesService = () => {
  let service;
  jest.isolateModules(() => {
    service = require('../../../src/components/chesService');
  });
  return service;
};

beforeAll(async () => {
  server = http.createServer((req, res) => {
    req.resume();
    req.on('end', () => {
      calls.push({ url: req.url, acceptEncoding: req.headers['accept-encoding'] });
      const handler = req.url === '/token' ? onToken : onChes;
      const [status, body] = handler(callsTo(req.url).length);
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(body));
    });
  });
  baseUrl = `http://127.0.0.1:${await listen(server)}`;
  Object.assign(mockConfig, {
    'serviceClient.commonServices.ches.endpoint': `${baseUrl}/ches`,
    'serviceClient.commonServices.ches.tokenEndpoint': `${baseUrl}/token`,
    'serviceClient.commonServices.ches.clientId': 'id',
    'serviceClient.commonServices.ches.clientSecret': 'secret',
  });
});

afterAll(async () => {
  await close(server);
});

beforeEach(() => {
  calls = [];
  onToken = (n) => [200, { access_token: `token-${n}`, expires_in: 300 }];
  onChes = () => [201, { txId: 'tx-1' }];
});

describe('chesService retries', () => {
  it('requests an uncompressed reply and returns the CHES response', async () => {
    const result = await loadChesService().merge({});

    expect(result).toEqual({ txId: 'tx-1' });
    expect(callsTo(MERGE_PATH)).toEqual([{ url: MERGE_PATH, acceptEncoding: 'identity' }]);
    expect(mockLog.warn).not.toHaveBeenCalled();
  });

  it('retries a 503 and returns the CHES response', async () => {
    onChes = (n) => (n === 1 ? [503, {}] : [201, { txId: 'tx-1' }]);

    const result = await loadChesService().merge({});

    expect(result).toEqual({ txId: 'tx-1' });
    expect(callsTo(MERGE_PATH)).toHaveLength(2);
    expect(mockLog.warn).toHaveBeenCalledWith(expect.stringContaining('failed with 503'), expect.anything());
  });

  it.each([500, 502, 504])('does not retry a %i', async (status) => {
    onChes = () => [status, {}];

    await expect(loadChesService().merge({})).rejects.toMatchObject({ status });

    expect(callsTo(MERGE_PATH)).toHaveLength(1);
    expect(mockLog.warn).not.toHaveBeenCalled();
  });

  it('retries an unreachable host twice, then throws a 502 Problem', async () => {
    const unused = http.createServer();
    const closedPort = await listen(unused);
    await close(unused);
    const chesService = loadChesService();
    chesService.apiUrl = `http://127.0.0.1:${closedPort}/ches`;

    await expect(chesService.merge({})).rejects.toMatchObject({ status: 502 });

    expect(mockLog.warn).toHaveBeenCalledTimes(2);
    expect(mockLog.warn).toHaveBeenCalledWith(expect.stringContaining('failed with ECONNREFUSED'), expect.anything());
  }, 10000);

  it('does not replay the token request when the token endpoint returns a 5xx', async () => {
    onToken = (n) => (n === 1 ? [503, {}] : [200, { access_token: `token-${n}`, expires_in: 300 }]);

    await expect(loadChesService().merge({})).rejects.toMatchObject({ status: 503 });

    expect(callsTo('/token')).toHaveLength(1);
    expect(callsTo(MERGE_PATH)).toHaveLength(0);
    expect(mockLog.warn).not.toHaveBeenCalled();
  });
});
