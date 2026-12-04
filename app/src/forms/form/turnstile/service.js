const { createHmac } = require('node:crypto');
const { isIP } = require('node:net');
const axios = require('axios');
const config = require('config');
const jwt = require('jsonwebtoken');
const Problem = require('api-problem');

const formService = require('../service');
const { turnstile } = require('../../common/constants');
const featureService = require('../../feature/service');
const allowance = require('./allowanceService');
const log = require('../../../components/log')(module.filename);

const ACTION = 'chefs_submit';
const VALIDITY_SECONDS = 900;
const COOKIE_PREFIX = 'chefs_turnstile_';

const isEnabled = () => featureService.isEnabled('turnstile');
const requiresVerification = async (form) =>
  isEnabled() && form.identityProviders?.some(({ code }) => turnstile.protectedIDPS.includes(code)) && (await featureService.isAllowed('turnstile', { formId: form.id }));

const cookieName = (formId) => COOKIE_PREFIX + formId.toLowerCase();
const identity = (req) => (req.currentUser.public ? 'public' : req.currentUser.id);

const isAllowedHostname = (hostname, allowedHostnames) => allowedHostnames.some((allowed) => hostname === allowed || (!isIP(allowed) && hostname.endsWith(`.${allowed}`)));

async function getProof(req, formId) {
  const prefix = cookieName(formId) + '=';
  let hostnames;
  for (const part of req.headers.cookie?.split(';') ?? []) {
    const cookie = part.trim();
    if (!cookie.startsWith(prefix)) continue;

    let proof;
    try {
      proof = jwt.verify(cookie.slice(prefix.length), config.get('server.submissionTokenKey'), {
        algorithms: ['HS256'],
        audience: ACTION,
        issuer: formId.toLowerCase(),
        subject: identity(req),
        maxAge: VALIDITY_SECONDS,
      });
    } catch {
      // An older cookie with a narrower path can appear before the current one.
      continue;
    }
    if (typeof proof.jti === 'string' && /^[a-f0-9]{64}$/.test(proof.jti) && Number.isInteger(proof.exp) && typeof proof.hostname === 'string') {
      hostnames ??= await featureService.getTurnstileHostnames();
      if (isAllowedHostname(proof.hostname, hostnames)) return proof;
    }
  }
  return null;
}

async function requireProof(req, form) {
  if (req.apiUser || !(await requiresVerification(form))) return null;
  const proof = await getProof(req, form.id);
  if (!proof) {
    throw new Problem(403, { detail: 'Complete bot verification before using this form.', code: 'TURNSTILE_REQUIRED' });
  }
  return proof;
}

async function hasUsableProof(req, formId) {
  const proof = await getProof(req, formId);
  return Boolean(proof && (req.query?.unused !== 'true' || !(await allowance.isSpent(proof))));
}

async function widgetKeys() {
  const keys = config.get('turnstile');
  const hostnames = await featureService.getTurnstileHostnames();
  if (!keys.siteKey || !keys.secretKey || hostnames.length === 0) {
    throw new Problem(500, { detail: 'Bot verification is currently unavailable.' });
  }
  return { ...keys, hostnames };
}

async function readStatus(req, form) {
  const verified = !(await requiresVerification(form)) || (await hasUsableProof(req, form.id));
  return verified ? { verified } : { verified, siteKey: (await widgetKeys()).siteKey };
}

async function verifyChallenge(req, form) {
  if (!(await requiresVerification(form)) || (await hasUsableProof(req, form.id))) return null;

  const token = req.body?.token;
  if (typeof token !== 'string' || !token || token.length > 2048) {
    throw new Problem(400, { detail: 'Invalid bot verification response.' });
  }

  const { secretKey, hostnames } = await widgetKeys();
  const formId = form.id.toLowerCase();
  let result;
  try {
    const { data } = await axios.post('https://challenges.cloudflare.com/turnstile/v0/siteverify', { secret: secretKey, response: token }, { timeout: 5000, maxRedirects: 0 });
    result = data;
  } catch (error) {
    log.warn('Turnstile Siteverify request failed', {
      formId,
      httpStatus: Number.isInteger(error?.response?.status) ? error.response.status : undefined,
      timedOut: error?.code === 'ECONNABORTED' || error?.code === 'ETIMEDOUT',
    });
    throw new Problem(502, { detail: 'Bot verification is currently unavailable.' });
  }
  const actionMismatch = result?.action !== ACTION;
  const cdataMismatch = result?.cdata !== formId;
  const hostname = typeof result?.hostname === 'string' ? result.hostname.toLowerCase() : '';
  const hostnameMismatch = !isAllowedHostname(hostname, hostnames);
  if (result?.success !== true || actionMismatch || cdataMismatch || hostnameMismatch) {
    const errorCodes = result?.['error-codes'];
    log.warn('Turnstile Siteverify response rejected', {
      formId,
      errorCodes: Array.isArray(errorCodes) ? errorCodes.filter((code) => typeof code === 'string' && /^[a-z-]{1,64}$/.test(code)) : [],
      actionMismatch,
      cdataMismatch,
      hostnameMismatch,
    });
    throw new Problem(403, { detail: 'Bot verification failed. Please try again.' });
  }

  const signingKey = config.get('server.submissionTokenKey');
  const proofId = createHmac('sha256', signingKey).update('chefs-turnstile-proof:').update(token).digest('hex');
  const proof = jwt.sign({ hostname }, signingKey, {
    jwtid: proofId,
    algorithm: 'HS256',
    audience: ACTION,
    issuer: formId,
    subject: identity(req),
    expiresIn: VALIDITY_SECONDS,
  });
  const secure = req.secure || process.env.NODE_ENV === 'production';
  return {
    name: cookieName(formId),
    value: proof,
    options: {
      httpOnly: true,
      secure,
      sameSite: secure ? 'none' : 'lax',
      partitioned: secure,
      path: config.get('server.basePath') + config.get('server.apiPath'),
      maxAge: VALIDITY_SECONDS * 1000,
    },
  };
}

async function requireSubmissionProof(req) {
  if (!req.apiUser && isEnabled()) {
    const form = await formService.readFormIdentityProviders(req.params.formId);
    return requireProof(req, form);
  }
}

module.exports = {
  requiresVerification,
  readStatus,
  verifyChallenge,
  requireProof,
  requireSubmissionProof,
};
