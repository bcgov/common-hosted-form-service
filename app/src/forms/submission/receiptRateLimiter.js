const Problem = require('api-problem');
const config = require('config');
const rateLimit = require('express-rate-limit');

const log = require('../../components/log')(module.filename);
const { ipKey } = require('../file/middleware/uploadRateLimit');

const SETTING_PREFIX = 'server.rateLimit.receipt.';
const DEFAULTS = Object.freeze({ windowMs: 600000, limit: 20, dailyWindowMs: 86400000, dailyLimit: 100 });

// Node timers cannot wait longer than this.
const MAX_SETTING = 2147483647;

const setting = (key) => {
  const path = `${SETTING_PREFIX}${key}`;
  if (!config.has(path)) return DEFAULTS[key];

  const value = Number(config.get(path));
  if (Number.isInteger(value) && value > 0 && value <= MAX_SETTING) return value;

  log.warn('Invalid receipt rate limit setting, using the default', { setting: path, default: DEFAULTS[key] });
  return DEFAULTS[key];
};

const limiter = (windowMs, limit) =>
  rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    // Every user that is not signed in has the id 'public'.
    keyGenerator: (req) => (req.currentUser?.idpUserId ? `user:${req.currentUser.id}` : ipKey(req.ip)),
    handler: (_req, _res, next) => {
      next(new Problem(429, { detail: 'Too many receipt requests. Please try again later.' }));
    },
  });

// Counts are per pod, by user or by address. Runs after currentUser.
const receiptRateLimiter = [limiter(setting('windowMs'), setting('limit')), limiter(setting('dailyWindowMs'), setting('dailyLimit'))];

module.exports = { receiptRateLimiter };
