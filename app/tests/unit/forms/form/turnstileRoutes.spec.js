const { Router } = require('express');
const config = require('config');
const request = require('supertest');
const { v4: uuid } = require('uuid');

const { expressHelper } = require('../../../common/helper');
const userAccess = require('../../../../src/forms/auth/middleware/userAccess');
const controller = require('../../../../src/forms/form/turnstile/controller');

const pass = (_req, _res, next) => next();
const authenticate = jest.spyOn(userAccess, 'currentUser').mockImplementation(pass);
const formPermissions = jest.fn(pass);
const submissionPermissions = jest.fn(pass);
jest.spyOn(userAccess, 'hasFormPermissions').mockReturnValue(formPermissions);
jest.spyOn(userAccess, 'hasSubmissionPermissions').mockReturnValue(submissionPermissions);

const readStatus = jest.spyOn(controller, 'readStatus').mockImplementation((_req, res) => res.sendStatus(200));
const verifyChallenge = jest.spyOn(controller, 'verifyChallenge').mockImplementation((_req, res) => res.sendStatus(204));
const readSubmissionStatus = jest.spyOn(controller, 'readSubmissionStatus').mockImplementation((_req, res) => res.sendStatus(200));
const verifySubmissionChallenge = jest.spyOn(controller, 'verifySubmissionChallenge').mockImplementation((_req, res) => res.sendStatus(204));

const verificationLimit = 2;
const statusLimit = 4;
const limits = {
  'server.rateLimit.turnstile.limitVerification': verificationLimit,
  'server.rateLimit.turnstile.limitStatus': statusLimit,
};
const getConfig = config.get.bind(config);
const hasConfig = config.has.bind(config);
const getConfigSpy = jest.spyOn(config, 'get').mockImplementation((key) => limits[key] ?? getConfig(key));
const hasConfigSpy = jest.spyOn(config, 'has').mockImplementation((key) => Object.hasOwn(limits, key) || hasConfig(key));
const router = Router();
router.use('/forms', require('../../../../src/forms/form/routes'));
router.use('/submissions', require('../../../../src/forms/submission/routes'));
hasConfigSpy.mockRestore();
getConfigSpy.mockRestore();
const app = request(expressHelper('/', router));

it('limits verification across both route families before authentication and leaves the status budget available', async () => {
  const formPath = `/forms/${uuid()}/turnstile`;
  const submissionPath = `/submissions/${uuid()}/turnstile`;

  for (let count = 0; count < verificationLimit; count += 1) {
    const path = count % 2 === 0 ? formPath : submissionPath;
    await app.post(path).expect(204);
  }
  for (const path of [formPath, submissionPath]) {
    const response = await app.post(path).expect(429);
    expect(response.headers['retry-after']).toBeDefined();
  }
  expect(authenticate).toHaveBeenCalledTimes(verificationLimit);
  expect(formPermissions).toHaveBeenCalledTimes(1);
  expect(submissionPermissions).toHaveBeenCalledTimes(1);
  expect(verifyChallenge).toHaveBeenCalledTimes(1);
  expect(verifySubmissionChallenge).toHaveBeenCalledTimes(1);

  for (let count = 0; count < statusLimit; count += 1) {
    const path = count % 2 === 0 ? formPath : submissionPath;
    await app.get(path).expect(200);
  }
  for (const path of [formPath, submissionPath]) {
    await app.get(path).expect(429);
  }
  expect(authenticate).toHaveBeenCalledTimes(verificationLimit + statusLimit);
  expect(readStatus).toHaveBeenCalledTimes(2);
  expect(readSubmissionStatus).toHaveBeenCalledTimes(2);
});
