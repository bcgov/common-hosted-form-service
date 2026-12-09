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
const PUBLIC_PROOF_HEADER = 'x-chefs-turnstile-proof';

const isEnabled = () => featureService.isEnabled('turnstile');
const requiresVerification = async (form) =>
  isEnabled() && form.identityProviders?.some(({ code }) => turnstile.protectedIDPS.includes(code)) && (await featureService.isAllowed('turnstile', { formId: form.id }));

const cookieName = (formId) => COOKIE_PREFIX + formId.toLowerCase();
const identity = (req) => (req.currentUser.public ? 'public' : req.currentUser.id);

function verifyProofJwt(rawToken, formId, subject) {
  if (typeof rawToken !== 'string' || !rawToken) return null;
  try {
    const proof = jwt.verify(rawToken, config.get('server.submissionTokenKey'), {
      algorithms: ['HS256'],
      audience: ACTION,
      issuer: formId.toLowerCase(),
      subject,
      maxAge: VALIDITY_SECONDS,
    });
    if (typeof proof.jti === 'string' && /^[a-f0-9]{64}$/.test(proof.jti) && Number.isInteger(proof.exp)) {
      return proof;
    }
  } catch {
    return null;
  }
  return null;
}

function getProofs(req, formId) {
  const prefix = cookieName(formId) + '=';
  const subject = identity(req);
  const proofs = [];
  for (const part of req.headers.cookie?.split(';') ?? []) {
    const cookie = part.trim();
    if (!cookie.startsWith(prefix)) continue;

    // An older or unpartitioned cookie can coexist with the current partitioned cookie.
    const proof = verifyProofJwt(cookie.slice(prefix.length), formId, subject);
    if (proof && proof.origin === undefined) proofs.push(proof);
  }
  return proofs;
}

async function findUnspentProof(proofs) {
  for (const proof of proofs) {
    if (!(await allowance.isSpent(proof))) return proof;
  }
  return null;
}

async function requireProof(req, form, { preferUnspent = false } = {}) {
  if (req.apiUser || !(await requiresVerification(form))) return null;
  const proofs = getProofs(req, form.id);
  if (!proofs.length) {
    throw new Problem(403, { detail: 'Complete bot verification before using this form.', code: 'TURNSTILE_REQUIRED' });
  }
  if (preferUnspent && proofs.length > 1) {
    return (await findUnspentProof(proofs)) ?? proofs[0];
  }
  return proofs[0];
}

async function requirePublicEmbedProof(req, form, origin) {
  if (!(await requiresVerification(form))) return null;
  const proof = verifyProofJwt(req.get(PUBLIC_PROOF_HEADER), form.id, 'public');
  if (!proof || proof.origin !== origin) {
    throw new Problem(403, { detail: 'Complete bot verification before using this form.', code: 'TURNSTILE_REQUIRED' });
  }
  return proof;
}

async function hasUsableProof(req, formId) {
  const proofs = getProofs(req, formId);
  if (!proofs.length) return false;
  return req.query?.unused === 'true' ? Boolean(await findUnspentProof(proofs)) : true;
}

function widgetKeys() {
  const keys = config.get('turnstile');
  const hostnames = (keys.hostnames ?? '')
    .split(',')
    .map((hostname) => hostname.trim().toLowerCase())
    .filter(Boolean);
  if (!keys.siteKey || !keys.secretKey || hostnames.length === 0) {
    throw new Problem(500, { detail: 'Bot verification is currently unavailable.' });
  }
  return { ...keys, hostnames };
}

function readSiteKey() {
  return widgetKeys().siteKey;
}

async function readStatus(req, form) {
  const verified = !(await requiresVerification(form)) || (await hasUsableProof(req, form.id));
  return verified ? { verified } : { verified, siteKey: widgetKeys().siteKey };
}

async function verifySiteverifyToken(token, formId) {
  if (typeof token !== 'string' || !token || token.length > 2048) {
    throw new Problem(400, { detail: 'Invalid bot verification response.' });
  }

  const { secretKey, hostnames } = widgetKeys();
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
  const hostnameMismatch = !hostnames.some((allowed) => hostname === allowed || (!isIP(allowed) && hostname.endsWith(`.${allowed}`)));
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
  return { proofId, signingKey };
}

async function verifyChallenge(req, form) {
  if (!(await requiresVerification(form)) || (await hasUsableProof(req, form.id))) return null;

  const formId = form.id.toLowerCase();
  const { proofId, signingKey } = await verifySiteverifyToken(req.body?.token, formId);
  const proof = jwt.sign({}, signingKey, {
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

async function verifyPublicEmbedChallenge(req, form, origin) {
  if (!(await requiresVerification(form))) return { verified: true, proof: null };

  const formId = form.id.toLowerCase();
  const { proofId, signingKey } = await verifySiteverifyToken(req.body?.token, formId);
  const proof = jwt.sign({ origin }, signingKey, {
    jwtid: proofId,
    algorithm: 'HS256',
    audience: ACTION,
    issuer: formId,
    subject: 'public',
    expiresIn: VALIDITY_SECONDS,
  });
  return { verified: true, proof };
}

const WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH']);

async function requireSubmissionProof(req) {
  if (!req.apiUser && isEnabled()) {
    const form = await formService.readFormIdentityProviders(req.params.formId);
    const isWrite = WRITE_METHODS.has(req.method);
    const proof = await requireProof(req, form, { preferUnspent: isWrite });
    // Reject non-JSON cross-site form POSTs (SameSite=None cookies attach to top-level form navigations).
    if (proof && isWrite && typeof req.is === 'function' && !req.is('application/json')) {
      throw new Problem(415, { detail: 'Protected form submissions must use application/json.' });
    }
    return proof;
  }
}

module.exports = {
  PUBLIC_PROOF_HEADER,
  requiresVerification,
  readSiteKey,
  readStatus,
  verifyChallenge,
  verifyPublicEmbedChallenge,
  requireProof,
  requirePublicEmbedProof,
  requireSubmissionProof,
};
