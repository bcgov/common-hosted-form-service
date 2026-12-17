const cors = require('cors');
const routes = require('express').Router();
const { Development, Permissions: P } = require('../common/constants');

const { currentUser, hasFormPermissions, hasSubmissionPermissions } = require('../auth/middleware/userAccess');
const controller = require('./controller');

// Checks access to the submission or form named in the body. The ids are put
// in req.params, where the access checks read them.
const hasHeaderAccess = (req, res, next) => {
  const { formId, submissionId } = req.body ?? {};
  if (submissionId) {
    req.params.formSubmissionId = submissionId;
    return hasSubmissionPermissions([P.SUBMISSION_READ])(req, res, next);
  }
  if (formId) {
    req.params.formId = formId;
    return hasFormPermissions([P.FORM_READ])(req, res, next);
  }
  return next();
};

// need to allow cors for OPTIONS call (localhost only)
// formio component will call OPTIONS pre-flight
routes.options('/external', cors({ origin: Development.LOCALHOST_ORIGIN }));

// called with encrypted headers, no current user!!!
routes.get('/external', cors({ origin: Development.LOCALHOST_ORIGIN }), async (req, res, next) => {
  await controller.callExternalApi(req, res, next);
});

routes.post('/headers', currentUser, hasHeaderAccess, async (req, res, next) => {
  await controller.generateProxyHeaders(req, res, next);
});

module.exports = routes;
