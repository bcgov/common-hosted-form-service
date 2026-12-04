const { isIP } = require('node:net');
const compression = require('compression');
const config = require('config');
const express = require('express');
const path = require('node:path');
const Problem = require('api-problem');
const querystring = require('node:querystring');
const qs = require('qs');
const clsRtracer = require('cls-rtracer');

const log = require('./src/components/log')(module.filename);
const httpLogger = require('./src/components/log').httpLogger;
const middleware = require('./src/forms/common/middleware');
const rateLimiter = require('./src/forms/common/middleware').apiKeyRateLimiter;
const v1Router = require('./src/routes/v1');
const webcomponentRouter = require('./src/webcomponents');
const { createEmbedRouter, isPullRequestBasePath } = require('./src/webcomponents/common/embedRoutes');
const gatewayRouter = require('./src/gateway');

const DataConnection = require('./src/db/dataConnection');
const dataConnection = new DataConnection();
const { eventStreamService } = require('./src/components/eventStreamService');
const clamAvScanner = require('./src/components/clamAvScanner');
const uploadCleanup = require('./src/forms/file/uploadCleanup');
const turnstileAllowance = require('./src/forms/form/turnstile/allowanceService');
const featureService = require('./src/forms/feature/service');

const statusService = require('./src/components/statusService');
statusService.registerConnection('dataConnection', 'Database', dataConnection, 'checkAll', 'checkConnection');
statusService.registerConnection('eventStreamService', 'Event Stream Service', eventStreamService, 'checkConnection', 'checkConnection');
statusService.registerConnection('clamAvScanner', 'Virus Scanner', clamAvScanner, 'checkConnection', 'checkConnection');

const apiRouter = express.Router();

let probeId;
const app = express();

// Configure query parser to use qs for nested query parameters
app.set('query parser', qs.parse);

app.use(compression());
app.use(express.json({ limit: config.get('server.bodyLimit') }));
app.use(express.urlencoded({ extended: true }));
app.use(middleware.limitJsonDepth());

// Express needs to know about the OpenShift proxy. With this setting Express
// pulls the IP address from the headers, rather than use the proxy IP address.
// This gives the correct IP address in the logs and for the rate limiting.
// See https://express-rate-limit.github.io/ERR_ERL_UNEXPECTED_X_FORWARDED_FOR
app.set('trust proxy', 1);

app.set('x-powered-by', false);

// Add correlation ID middleware early in the chain
// useHeader: true - Use existing X-Request-ID header if present, otherwise generate one
// echoHeader: true - Add the request ID to response headers
app.use(clsRtracer.expressMiddleware({ enableRequestId: true, useHeader: true, echoHeader: true }));

// Skip if running tests
if (process.env.NODE_ENV !== 'test') {
  // Initialize connections and exit if unsuccessful
  // Initialize connections and wait for completion
  statusService.initializeAllConnections();
  turnstileAllowance.startCleanup();
  app.use(httpLogger);

  if (config.has('files.uploads.cleanup')) {
    uploadCleanup.startUploadCleanupScheduler(config.get('files.uploads.cleanup'));
  }
}

const statusPath = `${config.get('server.basePath')}${config.get('server.apiPath')}/status`;

// Block requests until service is ready, except for /config and /status
app.use((req, res, next) => {
  // Only skip for exact /config or /status
  if (req.path === '/config' || req.path === statusPath) {
    return next();
  }
  const status = statusService.getStatus();
  if (status.ready) {
    next();
  } else if (status.stopped) {
    new Problem(503, { details: { message: 'Server is shutting down', ...status } }).send(res);
  } else {
    new Problem(503, { details: { message: 'Server is not ready', ...status } }).send(res);
  }
});

app.use(config.get('server.basePath') + config.get('server.apiPath'), rateLimiter);

// Frontend configuration endpoint
apiRouter.get('/config', (_req, res, next) => {
  try {
    const frontend = config.get('frontend');
    // we will need to pass
    const uploads = config.get('files.uploads');
    const feConfig = { ...frontend, uploads: uploads };
    let ess = config.util.cloneDeep(config.get('eventStreamService'));
    if (ess) {
      delete ess['username'];
      delete ess['password'];
      feConfig['eventStreamService'] = {
        ...ess,
      };
    }
    // Slim feature-flag catalog (codes + global enabled only; no allowlists).
    if (config.has('features')) {
      feConfig['features'] = config.get('features');
    }
    res.status(200).json(feConfig);
  } catch (err) {
    next(err);
  }
});

// Base API Directory
apiRouter.get('/api', (_req, res) => {
  const status = statusService.getStatus();
  if (status.stopped) {
    throw new Error('Server shutting down');
  } else {
    res.status(200).json('ok');
  }
});

// Host API endpoints
apiRouter.use(config.get('server.apiPath'), v1Router);
app.use(config.get('server.basePath'), apiRouter);

// Host web component endpoints (separate from API) and apply rate limiting
app.use(`${config.get('server.basePath')}/webcomponents`, rateLimiter, webcomponentRouter);

// Host gateway endpoints (separate from API) and apply rate limiting
app.use(`${config.get('server.basePath')}/gateway`, rateLimiter, gatewayRouter);

// Host the static frontend assets
const staticFilesPath = config.get('frontend.basePath');
app.use('/favicon.ico', (_req, res) => {
  res.redirect(`${staticFilesPath}/favicon.ico`);
});
// Web component releases and the frozen v1 embed scripts, ahead of the frontend build
app.use(`${staticFilesPath}/embed`, createEmbedRouter({ immutable: !isPullRequestBasePath(staticFilesPath) }));
app.use(staticFilesPath, async (req, res, next) => {
  if (featureService.isEnabled('turnstile')) {
    // The same SPA document serves every client-side route, including form submission.
    let documentPath;
    try {
      documentPath = path.posix.normalize(decodeURIComponent(req.path));
    } catch {
      return next(); // Let express.static handle malformed URL encoding.
    }
    if (documentPath === '/' || documentPath === '/index.html') {
      const hostnames = await featureService.getTurnstileHostnames();
      const ancestors = ["'self'", ...hostnames.flatMap((hostname) => (isIP(hostname) ? [`https://${hostname}`] : [`https://${hostname}`, `https://*.${hostname}`]))];
      res.append('Content-Security-Policy', `frame-ancestors ${ancestors.join(' ')}`);
      res.set('Cache-Control', 'no-store');
    }
  }
  next();
});
app.use(staticFilesPath, express.static(path.join(__dirname, 'frontend/dist')));

// After the static files too, so their errors (an unsatisfiable Range, a failed precondition)
// keep their 4xx status instead of reaching the 500 handler
app.use(middleware.errorHandler);

// Handle 500. Resets the DB pool only for connection errors.
app.use(middleware.finalErrorHandler({ dataConnection, statusService, log }));

// Handle 404
app.use((req, res) => {
  if (req.originalUrl.startsWith(`${config.get('server.basePath')}/api`)) {
    // Return a 404 problem if attempting to access API
    new Problem(404, 'Page Not Found', {
      detail: req.originalUrl,
    }).send(res);
  } else {
    // Redirect any non-API requests to static frontend with redirect breadcrumb
    const query = querystring.stringify({ ...req.query, r: req.path });
    res.redirect(`${staticFilesPath}/?${query}`);
  }
});

// Prevent unhandled errors from crashing application
process.on('unhandledRejection', (err) => {
  if (err && err.stack) {
    log.error(err);
  }
});

// Graceful shutdown support
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
process.on('SIGUSR1', shutdown);
process.on('SIGUSR2', shutdown);
process.on('exit', () => {
  log.info('Exiting...');
});

/**
 * @function shutdown
 * Shuts down this application after at least 3 seconds.
 */
function shutdown() {
  log.info('Received kill signal. Shutting down...');
  const status = statusService.getStatus();
  // Wait 3 seconds before starting cleanup
  if (!status.stopped) setTimeout(cleanup, 3000);
}

/**
 * @function cleanup
 * Cleans up connections in this application.
 */
function cleanup() {
  log.info('Service no longer accepting traffic', { function: 'cleanup' });
  statusService.stopAll();

  log.info('Cleaning up...', { function: 'cleanup' });
  clearInterval(probeId);
  uploadCleanup.stopUploadCleanupScheduler();
  turnstileAllowance.stopCleanup();

  eventStreamService.closeConnection();
  dataConnection.close(() => process.exit());

  // Wait 10 seconds max before hard exiting
  setTimeout(() => process.exit(), 10000);
}

module.exports = app;
