const express = require('express');
const request = require('supertest');

const environmentConfig = require('../../../../config/custom-environment-variables.json');
const defaultConfig = require('../../../../config/default.json');

//
// The limiter reads its settings when the module loads, so these tests load a
// fresh copy with test settings layered over the real config.
//

const SETTING_PREFIX = 'server.rateLimit.receipt.';
const DEFAULT_POLICY = '20;w=600';
const DEFAULT_DAILY_POLICY = '100;w=86400';

const loadWith = (settings) => {
  const overrides = Object.fromEntries(Object.entries(settings).map(([key, value]) => [`${SETTING_PREFIX}${key}`, value]));
  let loaded;
  jest.isolateModules(() => {
    const realConfig = jest.requireActual('config');
    jest.doMock('config', () => ({
      ...realConfig,
      has: (path) => Object.hasOwn(overrides, path) || realConfig.has(path),
      get: (path) => (Object.hasOwn(overrides, path) ? overrides[path] : realConfig.get(path)),
      util: realConfig.util,
    }));
    loaded = require('../../../../src/forms/submission/receiptRateLimiter');
  });
  jest.dontMock('config');
  return loaded.receiptRateLimiter;
};

const appWith = (settings) => {
  const app = express();
  app.set('trust proxy', 1);
  app.use((req, _res, next) => {
    const id = req.headers['x-user'];
    req.currentUser = id ? { id, idpUserId: id } : { id: 'public', public: true };
    next();
  });
  app.post('/', loadWith(settings), (_req, res) => res.sendStatus(200));
  app.use((err, _req, res, _next) => err.send(res)); // eslint-disable-line no-unused-vars
  return request(app);
};

const post = (agent, address, user) => {
  const req = agent.post('/').set('X-Forwarded-For', address);
  return user ? req.set('X-User', user) : req;
};

describe('receipt limit settings', () => {
  it('should have the default values in the config', () => {
    expect(defaultConfig.server.rateLimit.receipt).toEqual({ windowMs: '600000', limit: '20', dailyWindowMs: '86400000', dailyLimit: '100' });
  });

  it('should each have an environment variable', () => {
    expect(environmentConfig.server.rateLimit.receipt).toEqual({
      windowMs: 'SERVER_RATELIMIT_RECEIPT_WINDOWMS',
      limit: 'SERVER_RATELIMIT_RECEIPT_LIMIT',
      dailyWindowMs: 'SERVER_RATELIMIT_RECEIPT_DAILYWINDOWMS',
      dailyLimit: 'SERVER_RATELIMIT_RECEIPT_DAILYLIMIT',
    });
  });
});

describe('receiptRateLimiter', () => {
  it('should count signed-in requests by user', async () => {
    const agent = appWith({ limit: '2' });

    expect((await post(agent, '198.51.100.1', 'a')).status).toBe(200);
    expect((await post(agent, '198.51.100.2', 'a')).status).toBe(200);
    expect((await post(agent, '198.51.100.3', 'a')).status).toBe(429);
    expect((await post(agent, '198.51.100.3', 'b')).status).toBe(200);
  });

  it('should count other requests by address', async () => {
    const agent = appWith({ limit: '1' });

    expect((await post(agent, '198.51.100.1')).status).toBe(200);
    expect((await post(agent, '198.51.100.1')).status).toBe(429);
    expect((await post(agent, '198.51.100.2')).status).toBe(200);
    expect((await post(agent, '198.51.100.1', 'a')).status).toBe(200);
  });

  it.each([
    ['short', { limit: '1', windowMs: '60000' }, '1;w=60'],
    ['daily', { dailyLimit: '1', dailyWindowMs: '120000' }, '1;w=120'],
  ])('should refuse requests over the %s limit', async (_name, settings, policy) => {
    const agent = appWith(settings);

    await post(agent, '198.51.100.1');
    const response = await post(agent, '198.51.100.1');

    expect(response.status).toBe(429);
    expect(response.body.detail).toBe('Too many receipt requests. Please try again later.');
    expect(response.headers['ratelimit-policy']).toBe(policy);
    expect(Number(response.headers['retry-after'])).toBeGreaterThan(0);
  });

  it.each(['', '0', '-5', '1.5', 'ten', '99999999999'])('should use the defaults for the setting %j', async (value) => {
    const agent = appWith({ limit: value, windowMs: value, dailyLimit: value, dailyWindowMs: value });
    const responses = [];
    for (let i = 0; i < 21; i += 1) responses.push(await post(agent, '198.51.100.1'));

    expect(responses[0].headers['ratelimit-policy']).toBe(DEFAULT_DAILY_POLICY);
    expect(responses.map((r) => r.status)).toEqual([...new Array(20).fill(200), 429]);
    expect(responses[20].headers['ratelimit-policy']).toBe(DEFAULT_POLICY);
  });
});
