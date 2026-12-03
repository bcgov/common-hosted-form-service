const http = require('node:http');

const mockLog = { warn: jest.fn(), error: jest.fn(), debug: jest.fn(), info: jest.fn(), verbose: jest.fn() };
jest.mock('../../../src/components/log', () => jest.fn(() => mockLog));

const ClientConnection = require('../../../src/components/clientConnection');

let server;
let baseUrl;
let calls;
let onToken;
let onApi;

const tokenOk = (n, expiresIn = 300) => [200, { access_token: `token-${n}`, expires_in: expiresIn }];
const callsTo = (path) => calls.filter((c) => c.url === path);
const connect = () => new ClientConnection({ tokenUrl: `${baseUrl}/token`, clientId: 'id', clientSecret: 'secret' });

beforeAll(async () => {
  server = http.createServer((req, res) => {
    req.resume();
    req.on('end', () => {
      calls.push({ url: req.url, authorization: req.headers.authorization });
      const handler = req.url === '/token' ? onToken : onApi;
      const [status, body] = handler(callsTo(req.url).length);
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(body));
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
});

beforeEach(() => {
  calls = [];
  onToken = (n) => tokenOk(n);
  onApi = () => [200, { ok: true }];
});

describe('ClientConnection', () => {
  it('sends the cached bearer token on each request', async () => {
    const { axios } = connect();

    await axios.get(`${baseUrl}/api`);
    await axios.get(`${baseUrl}/api`);

    expect(callsTo('/token')).toHaveLength(1);
    expect(callsTo('/api').map((c) => c.authorization)).toEqual(['Bearer token-1', 'Bearer token-1']);
  });

  it('does not cache a token that expires within the expiry margin', async () => {
    onToken = (n) => tokenOk(n, 30);
    const { axios } = connect();

    await axios.get(`${baseUrl}/api`);
    await axios.get(`${baseUrl}/api`);

    expect(callsTo('/api').map((c) => c.authorization)).toEqual(['Bearer token-1', 'Bearer token-2']);
  });

  it('refreshes the token and retries once on a 401', async () => {
    onApi = (n) => (n === 1 ? [401, {}] : [200, { ok: true }]);

    const { data } = await connect().axios.get(`${baseUrl}/api`);

    expect(data).toEqual({ ok: true });
    expect(callsTo('/api').map((c) => c.authorization)).toEqual(['Bearer token-1', 'Bearer token-2']);
    expect(mockLog.warn).toHaveBeenCalledTimes(1);
  });

  it('rejects when the retried request also returns 401', async () => {
    onApi = () => [401, {}];

    await expect(connect().axios.get(`${baseUrl}/api`)).rejects.toMatchObject({ response: { status: 401 } });

    expect(callsTo('/api')).toHaveLength(2);
  });

  it('rejects without retrying when the token endpoint returns 401', async () => {
    onToken = (n) => (n === 1 ? [401, { error: 'invalid_client' }] : tokenOk(n));

    await expect(connect().axios.get(`${baseUrl}/api`)).rejects.toMatchObject({ response: { status: 401 } });

    expect(callsTo('/token')).toHaveLength(1);
    expect(callsTo('/api')).toHaveLength(0);
    expect(mockLog.warn).not.toHaveBeenCalled();
  });
});
