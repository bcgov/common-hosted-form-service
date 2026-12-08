const axios = require('axios');
const jwt = require('jsonwebtoken');
const config = require('config');
const { getMockReq, getMockRes } = require('@jest-mock/express');

const service = require('../../../../src/forms/form/service');
const authService = require('../../../../src/forms/auth/service');
const featureService = require('../../../../src/forms/feature/service');
const controller = require('../../../../src/forms/form/turnstile/controller');
const serviceUnderTest = require('../../../../src/forms/form/turnstile/service');
const allowance = require('../../../../src/forms/form/turnstile/allowanceService');
const log = require('../../../../src/components/log');

jest.mock('../../../../src/components/log', () => {
  const actual = jest.requireActual('../../../../src/components/log');
  const turnstileLogger = { warn: jest.fn() };
  return Object.assign((filename) => (filename?.endsWith('/turnstile/service.js') ? turnstileLogger : actual(filename)), actual, { turnstileLogger });
});

const formId = '343a19be-1077-4437-91fd-dc989a2b3d87';
const form = { id: formId, identityProviders: [{ code: 'idir' }, { code: 'bceid-basic' }] };

const request = (overrides = {}) =>
  getMockReq({
    params: { formId },
    currentUser: { id: 'submitter' },
    baseUrl: '/app/api/v1/forms',
    secure: true,
    ...overrides,
  });

beforeEach(() => {
  log.turnstileLogger.warn.mockClear();
  jest.spyOn(featureService, 'isEnabled').mockReturnValue(true);
  jest.spyOn(featureService, 'isAllowed').mockResolvedValue(true);
  jest.spyOn(service, 'readFormIdentityProviders').mockResolvedValue(form);
  const getConfig = config.get.bind(config);
  jest
    .spyOn(config, 'get')
    .mockImplementation((key) => (key === 'turnstile' ? { siteKey: 'site-key', secretKey: 'secret-key', hostnames: 'localhost, test.example.com' } : getConfig(key)));
});

afterEach(() => jest.restoreAllMocks());

test('accepts a nested subdomain of an allowed widget hostname', async () => {
  const hostname = 'nested.forms.test.example.com';
  jest.spyOn(axios, 'post').mockResolvedValue({ data: { success: true, action: 'chefs_submit', hostname, cdata: formId } });

  await expect(serviceUnderTest.verifyChallenge(request({ body: { token: 'cloudflare-token' } }), form)).resolves.toMatchObject({
    name: expect.stringMatching(/^chefs_turnstile_/),
  });
});

test.each(['fake-test.example.com', 'test.example.com.other.example'])('rejects the lookalike hostname %s', async (hostname) => {
  jest.spyOn(axios, 'post').mockResolvedValue({ data: { success: true, action: 'chefs_submit', hostname, cdata: formId } });

  await expect(serviceUnderTest.verifyChallenge(request({ body: { token: 'cloudflare-token' } }), form)).rejects.toMatchObject({ status: 403 });
});

test('allows protected forms to load and submit while Turnstile is off', async () => {
  featureService.isEnabled.mockRestore();
  config.get.mockImplementation((key) => {
    if (key === 'features.turnstile.enabled') return 'false';
    throw new Error(`Unexpected config lookup: ${key}`);
  });
  const post = jest.spyOn(axios, 'post');

  await expect(serviceUnderTest.requireProof(request(), form)).resolves.toBeNull();
  expect(featureService.isAllowed).not.toHaveBeenCalled();
  await expect(serviceUnderTest.requireSubmissionProof(request())).resolves.toBeUndefined();
  expect(service.readFormIdentityProviders).not.toHaveBeenCalled();
  await expect(serviceUnderTest.readStatus(request(), form)).resolves.toEqual({ verified: true });
  await expect(serviceUnderTest.verifyChallenge(request(), form)).resolves.toBeNull();
  expect(post).not.toHaveBeenCalled();
});

test('requires proof based on all configured providers and opens an IDIR-only form', async () => {
  const { res, next } = getMockRes();
  await controller.readStatus(request(), res, next);
  expect(res.json).toHaveBeenLastCalledWith({ verified: false, siteKey: 'site-key' });
  await expect(serviceUnderTest.requireProof(request(), form)).rejects.toMatchObject({ status: 403 });

  service.readFormIdentityProviders.mockResolvedValue({ ...form, identityProviders: [{ code: 'idir' }] });
  await controller.readStatus(request(), res, next);
  expect(res.json).toHaveBeenLastCalledWith({ verified: true });
});

test('skips verification consistently for an exempted form', async () => {
  featureService.isAllowed.mockResolvedValue(false);

  await expect(serviceUnderTest.readStatus(request(), form)).resolves.toEqual({ verified: true });
  await expect(serviceUnderTest.verifyChallenge(request(), form)).resolves.toBeNull();
  await expect(serviceUnderTest.requireProof(request(), form)).resolves.toBeNull();
  expect(featureService.isAllowed).toHaveBeenCalledWith('turnstile', { formId });
});

test('fails closed for a public form when the widget is unconfigured', async () => {
  const { res, next } = getMockRes();
  service.readFormIdentityProviders.mockResolvedValue({ ...form, identityProviders: [{ code: 'public' }] });
  config.get.mockReturnValueOnce({ siteKey: '', secretKey: '' });

  await controller.readStatus(request({ currentUser: { public: true } }), res, next);

  expect(next).toHaveBeenCalledWith(expect.objectContaining({ status: 500 }));
  expect(res.json).not.toHaveBeenCalled();
});

test('issues and validates a signed cookie bound to the form and submitter', async () => {
  jest.spyOn(axios, 'post').mockResolvedValue({ data: { success: true, action: 'chefs_submit', hostname: 'localhost', cdata: formId } });
  const { res, next } = getMockRes();
  await controller.verifyChallenge(request({ body: { token: 'cloudflare-token' } }), res, next);

  expect(res.sendStatus).toHaveBeenCalledWith(204);
  const [name, proof, options] = res.cookie.mock.calls[0];
  expect(options).toMatchObject({ httpOnly: true, secure: true, sameSite: 'none', partitioned: true, maxAge: 900_000 });
  const headers = { cookie: `${name}=${proof}` };
  await expect(serviceUnderTest.requireProof(request({ headers }), form)).resolves.toMatchObject({ sub: 'submitter' });
  await expect(serviceUnderTest.requireProof(request({ headers, currentUser: { id: 'other-user' } }), form)).rejects.toMatchObject({ status: 403 });
  await expect(serviceUnderTest.requireProof(request({ headers }), { ...form, id: 'other-form' })).rejects.toMatchObject({ status: 403 });
  const expiredAt = Date.now() + 900_000;
  jest.spyOn(Date, 'now').mockReturnValue(expiredAt);
  await expect(serviceUnderTest.requireProof(request({ headers }), form)).rejects.toMatchObject({ status: 403 });
});

test('issues and validates an origin-bound public embed proof token', async () => {
  const publicForm = { id: formId, identityProviders: [{ code: 'public' }] };
  jest.spyOn(axios, 'post').mockResolvedValue({ data: { success: true, action: 'chefs_submit', hostname: 'localhost', cdata: formId } });
  const { verified, proof } = await serviceUnderTest.verifyPublicEmbedChallenge(request({ body: { token: 'cloudflare-token' } }), publicForm, 'https://partner.example');
  expect(verified).toBe(true);
  expect(typeof proof).toBe('string');

  const withHeader = (header, overrides = {}) =>
    request({
      currentUser: { public: true },
      get: (name) => (name.toLowerCase() === 'x-chefs-turnstile-proof' ? header : undefined),
      ...overrides,
    });

  await expect(serviceUnderTest.requirePublicEmbedProof(withHeader(proof), publicForm, 'https://partner.example')).resolves.toMatchObject({
    sub: 'public',
    origin: 'https://partner.example',
  });
  await expect(serviceUnderTest.requirePublicEmbedProof(withHeader(proof), publicForm, 'https://other.example')).rejects.toMatchObject({ status: 403, code: 'TURNSTILE_REQUIRED' });
  await expect(serviceUnderTest.requirePublicEmbedProof(withHeader(undefined), publicForm, 'https://partner.example')).rejects.toMatchObject({
    status: 403,
    code: 'TURNSTILE_REQUIRED',
  });
  // Embed proof cannot be reused as a hosted cookie proof.
  await expect(
    serviceUnderTest.requireProof(request({ currentUser: { public: true }, headers: { cookie: `chefs_turnstile_${formId}=${proof}` } }), publicForm)
  ).rejects.toMatchObject({
    status: 403,
  });
});

test('selects an unspent cookie when duplicate proof cookies coexist', async () => {
  jest.spyOn(axios, 'post').mockResolvedValue({ data: { success: true, action: 'chefs_submit', hostname: 'localhost', cdata: formId } });
  const first = await serviceUnderTest.verifyChallenge(request({ body: { token: 'token-1' } }), form);
  const second = await serviceUnderTest.verifyChallenge(request({ body: { token: 'token-2' } }), form);
  const firstJti = jwt.decode(first.value).jti;
  const secondJti = jwt.decode(second.value).jti;
  jest.spyOn(allowance, 'isSpent').mockImplementation(async (proof) => proof.jti === firstJti);

  const req = request({
    method: 'POST',
    is: (type) => type === 'application/json',
    query: { unused: 'true' },
    headers: { cookie: `${first.name}=${first.value}; ${second.name}=${second.value}` },
  });
  await expect(serviceUnderTest.readStatus(req, form)).resolves.toEqual({ verified: true });
  await expect(serviceUnderTest.requireSubmissionProof(req)).resolves.toMatchObject({ jti: secondJti });
});

test('rejects non-JSON POST submissions for Turnstile-protected forms', async () => {
  jest.spyOn(axios, 'post').mockResolvedValue({ data: { success: true, action: 'chefs_submit', hostname: 'localhost', cdata: formId } });
  const cookie = await serviceUnderTest.verifyChallenge(request({ body: { token: 'cloudflare-token' } }), form);
  const formPostReq = request({
    method: 'POST',
    is: () => false,
    headers: { cookie: `${cookie.name}=${cookie.value}` },
  });

  await expect(serviceUnderTest.requireSubmissionProof(formPostReq)).rejects.toMatchObject({ status: 415 });
});

test('uses a Lax proof cookie on local HTTP', async () => {
  jest.spyOn(axios, 'post').mockResolvedValue({ data: { success: true, action: 'chefs_submit', hostname: 'localhost', cdata: formId } });

  const cookie = await serviceUnderTest.verifyChallenge(request({ hostname: 'localhost', secure: false, body: { token: 'cloudflare-token' } }), form);

  expect(cookie.options).toMatchObject({ secure: false, sameSite: 'lax', partitioned: false });
});

test('rejects a token that Cloudflare verified for a different form', async () => {
  jest.spyOn(axios, 'post').mockResolvedValue({ data: { success: true, action: 'chefs_submit', hostname: 'localhost', cdata: 'other-form' } });
  const { res, next } = getMockRes();
  await controller.verifyChallenge(request({ body: { token: 'cloudflare-token' } }), res, next);

  expect(next).toHaveBeenCalledWith(expect.objectContaining({ status: 403 }));
  expect(res.cookie).not.toHaveBeenCalled();
});

test('verifies a saved draft against its stored form and issues proof for both API routes', async () => {
  jest.spyOn(authService, 'getSubmissionForm').mockResolvedValue({ form });
  jest.spyOn(axios, 'post').mockResolvedValue({ data: { success: true, action: 'chefs_submit', hostname: 'localhost', cdata: formId } });
  const { res, next } = getMockRes();
  await controller.verifySubmissionChallenge(request({ params: { formSubmissionId: 'saved-draft' }, body: { token: 'cloudflare-token' } }), res, next);

  expect(authService.getSubmissionForm).toHaveBeenCalledWith('saved-draft');
  expect(service.readFormIdentityProviders).not.toHaveBeenCalled();
  expect(res.cookie).toHaveBeenCalledWith(expect.any(String), expect.any(String), expect.objectContaining({ path: '/app/api/v1' }));
  expect(res.sendStatus).toHaveBeenCalledWith(204);
});

test('rejects a successful Cloudflare challenge from a hostname outside this deployment', async () => {
  jest.spyOn(axios, 'post').mockResolvedValue({ data: { success: true, action: 'chefs_submit', hostname: 'other.example.com', cdata: formId } });
  const { res, next } = getMockRes();
  await controller.verifyChallenge(request({ body: { token: 'cloudflare-token' } }), res, next);

  expect(next).toHaveBeenCalledWith(expect.objectContaining({ status: 403 }));
  expect(res.cookie).not.toHaveBeenCalled();
  expect(log.turnstileLogger.warn).toHaveBeenCalledWith('Turnstile Siteverify response rejected', {
    formId,
    errorCodes: [],
    actionMismatch: false,
    cdataMismatch: false,
    hostnameMismatch: true,
  });
});

test('logs Cloudflare error codes and mismatches without logging the response payload', async () => {
  jest.spyOn(axios, 'post').mockResolvedValue({
    data: { success: false, 'error-codes': ['timeout-or-duplicate'], action: 'wrong-action', cdata: 'other-form', hostname: 'localhost' },
  });

  await expect(serviceUnderTest.verifyChallenge(request({ body: { token: 'cloudflare-token' } }), form)).rejects.toMatchObject({ status: 403 });
  expect(log.turnstileLogger.warn).toHaveBeenCalledWith('Turnstile Siteverify response rejected', {
    formId,
    errorCodes: ['timeout-or-duplicate'],
    actionMismatch: true,
    cdataMismatch: true,
    hostnameMismatch: false,
  });
});

test('logs Siteverify request failures without logging the Axios error or request data', async () => {
  jest.spyOn(axios, 'post').mockRejectedValue({
    code: 'ECONNABORTED',
    config: { data: { secret: 'secret-key', response: 'cloudflare-token' } },
  });

  await expect(serviceUnderTest.verifyChallenge(request({ body: { token: 'cloudflare-token' } }), form)).rejects.toMatchObject({ status: 502 });
  expect(log.turnstileLogger.warn).toHaveBeenCalledWith('Turnstile Siteverify request failed', {
    formId,
    httpStatus: undefined,
    timedOut: true,
  });
});

test('keeps the form available after spending a proof and renews it for another submission', async () => {
  jest.spyOn(axios, 'post').mockResolvedValue({ data: { success: true, action: 'chefs_submit', hostname: 'localhost', cdata: formId } });
  const isSpent = jest.spyOn(allowance, 'isSpent').mockResolvedValue(true);
  const { res, next } = getMockRes();
  await controller.verifyChallenge(request({ body: { token: 'first-token' } }), res, next);
  const [name, firstProof] = res.cookie.mock.calls[0];
  const headers = { cookie: `${name}=${firstProof}` };

  await controller.readStatus(request({ headers }), res, next);
  expect(res.json).toHaveBeenLastCalledWith({ verified: true });
  expect(isSpent).not.toHaveBeenCalled();

  const renewal = { headers, query: { unused: 'true' } };
  await controller.readStatus(request(renewal), res, next);
  expect(res.json).toHaveBeenLastCalledWith({ verified: false, siteKey: 'site-key' });

  await controller.verifyChallenge(request({ ...renewal, body: { token: 'new-token' } }), res, next);
  const [, renewedProof] = res.cookie.mock.calls[1];
  expect(jwt.decode(renewedProof).jti).not.toEqual(jwt.decode(firstProof).jti);

  await controller.verifyChallenge(request({ body: { token: 'first-token' } }), res, next);
  expect(jwt.decode(res.cookie.mock.calls[2][1]).jti).toEqual(jwt.decode(firstProof).jti);
});

test('rejects unavailable or spent proof when claiming a submission transaction', async () => {
  const trx = { raw: jest.fn().mockResolvedValue({ rows: [] }) };
  await allowance.consume(trx, null);
  expect(trx.raw).not.toHaveBeenCalled();

  await expect(allowance.consume(trx, { jti: 'proof-id', exp: 123 })).rejects.toMatchObject({
    status: 403,
    code: 'TURNSTILE_REQUIRED',
  });
  expect(trx.raw).toHaveBeenCalledTimes(1);
});

test('stops the proof cleanup timer on shutdown and only starts one timer', () => {
  jest.useFakeTimers();
  try {
    allowance.startCleanup();
    allowance.startCleanup();
    expect(jest.getTimerCount()).toBe(1);
    allowance.stopCleanup();
    expect(jest.getTimerCount()).toBe(0);
  } finally {
    allowance.stopCleanup();
    jest.useRealTimers();
  }
});
