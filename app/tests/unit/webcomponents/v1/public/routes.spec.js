const axios = require('axios');
const config = require('config');
const express = require('express');
const request = require('supertest');

// Upload and virus scan stand-ins: record that the body was read and attach a file
const mockUploads = [];
jest.mock('../../../../../src/forms/file/middleware/upload', () => ({
  fileUpload: {
    upload: (req, _res, next) => {
      mockUploads.push(req.params.formId);
      req.file = { originalname: 'evidence.pdf' };
      next();
    },
  },
}));
jest.mock('../../../../../src/forms/file/middleware/virusScan', () => ({ scanFile: (_req, _res, next) => next() }));
// The anonymous upload limit itself is covered by the uploadRateLimit tests; here, only where it runs
const mockLimitAnonymousUploads = jest.fn((_req, _res, next) => next());
jest.mock('../../../../../src/forms/file/middleware/uploadRateLimit', () => ({ limitAnonymousUploads: (...args) => mockLimitAnonymousUploads(...args) }));

const authService = require('../../../../../src/forms/auth/service');
const fileController = require('../../../../../src/forms/file/controller');
const fileService = require('../../../../../src/forms/file/service');
const formService = require('../../../../../src/forms/form/service');
const featureService = require('../../../../../src/forms/feature/service');
const submissionService = require('../../../../../src/forms/submission/service');
const webcomponentSettingsService = require('../../../../../src/forms/form/webcomponentSettings/service');
const webcomponentRouter = require('../../../../../src/webcomponents');
const publicController = require('../../../../../src/webcomponents/v1/public/controller');

// Runs the real web component router (credential stripping, runtime-auth, origin check, controller); services are stubbed.

const publicForm = '11111111-1111-4111-8111-111111111111';
const loginForm = '22222222-2222-4222-8222-222222222222';
const noOriginsForm = '33333333-3333-4333-8333-333333333333';
const allowedOrigin = 'https://www.example.com';

const forms = {
  [publicForm]: { identityProviders: [{ code: 'public' }], allowedOrigins: [allowedOrigin] },
  [loginForm]: { identityProviders: [{ code: 'idir' }], allowedOrigins: [allowedOrigin] },
  [noOriginsForm]: { identityProviders: [{ code: 'public' }], allowedOrigins: [] },
};

const schema = { display: 'form', components: [{ type: 'textfield', key: 'name' }] };
const fileSchema = { display: 'form', components: [{ type: 'simplefile', key: 'upload', input: true }] };
const body = { submission: { data: { name: 'Ada' } } };
const wrongApiKey = Buffer.from(`${publicForm}:wrong`).toString('base64');

describe('webcomponents/v1/public routes', () => {
  let app;
  let handlers;

  // runtime-auth reads the published form itself, so a refused request shows as a handler that never ran
  const expectNoHandler = () => {
    for (const handler of handlers) expect(handler).not.toHaveBeenCalled();
  };

  beforeEach(() => {
    jest.spyOn(featureService, 'isEnabled').mockReturnValue(false);
    jest.spyOn(authService, 'readUser').mockResolvedValue({ id: 'public-user-id', username: 'public-user', idpCode: 'public' });
    jest.spyOn(formService, 'readForm').mockImplementation(async (formId) => {
      const form = forms[formId];
      if (!form) throw new Error('NotFoundError');
      return { id: formId, identityProviders: form.identityProviders, active: true };
    });
    // runtime-auth loads the published form for these routes, so this is what it resolves
    jest.spyOn(formService, 'readPublishedForm').mockImplementation(async (formId) => {
      const form = forms[formId];
      if (!form) throw new Error('NotFoundError');
      return { id: formId, name: 'Form', active: true, identityProviders: form.identityProviders, versions: [{ id: 'version-1', schema }] };
    });
    jest.spyOn(formService, 'createSubmission').mockResolvedValue({
      id: '44444444-4444-4444-8444-444444444444',
      confirmationId: '44444444',
      createdAt: '2026-10-23T00:00:00.000Z',
      createdBy: 'public',
      submission: body.submission,
    });
    jest.spyOn(webcomponentSettingsService, 'readAllowedOrigins').mockImplementation(async (formId) => forms[formId].allowedOrigins);
    mockUploads.length = 0;
    mockLimitAnonymousUploads.mockClear();

    handlers = [jest.spyOn(publicController, 'readFormSchema'), jest.spyOn(publicController, 'createSubmission')];

    app = express();
    app.use(express.json());
    app.use('/webcomponents', webcomponentRouter);
    // eslint-disable-next-line no-unused-vars
    app.use((err, _req, res, _next) => res.status(err.status || 500).json({ detail: err.detail || err.message, code: err.code }));
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('Turnstile protection on anonymous web component routes', () => {
    const fileId = '55555555-5555-4555-8555-555555555555';
    const path = `/webcomponents/v1/public/${publicForm}`;

    beforeEach(() => {
      jest.spyOn(featureService, 'isEnabled').mockImplementation((code) => code === 'turnstile');
      jest.spyOn(featureService, 'isAllowed').mockResolvedValue(true);
      const getConfig = config.get.bind(config);
      jest.spyOn(config, 'get').mockImplementation((key) => (key === 'turnstile' ? { siteKey: 'site-key', secretKey: 'secret-key', hostnames: 'localhost' } : getConfig(key)));
    });

    it('rejects anonymous component reads, writes, uploads, and deletes without proof', async () => {
      const schemaRes = await request(app).get(`${path}/schema`).set('Origin', allowedOrigin).expect(403);
      expect(schemaRes.body.code).toBe('TURNSTILE_REQUIRED');
      const submitRes = await request(app).post(`${path}/submit`).set('Origin', allowedOrigin).send(body).expect(403);
      expect(submitRes.body.code).toBe('TURNSTILE_REQUIRED');
      const uploadRes = await request(app).post(`${path}/files`).set('Origin', allowedOrigin).expect(403);
      expect(uploadRes.body.code).toBe('TURNSTILE_REQUIRED');
      const deleteRes = await request(app).delete(`${path}/files/${fileId}`).set('Origin', allowedOrigin).expect(403);
      expect(deleteRes.body.code).toBe('TURNSTILE_REQUIRED');
      expectNoHandler();
      expect(mockUploads).toHaveLength(0);
      expect(formService.createSubmission).not.toHaveBeenCalled();
    });

    it('serves a CSP-restricted turnstile gate, verifies tokens, and accepts origin-bound proof headers', async () => {
      await request(app).get(`${path}/turnstile-gate`).query({ origin: 'https://evil.example' }).expect(403);

      const gateRes = await request(app).get(`${path}/turnstile-gate`).query({ origin: allowedOrigin }).expect(200);
      expect(gateRes.headers['cache-control']).toBe('no-store');
      expect(gateRes.headers['content-security-policy']).toContain(`frame-ancestors 'self' ${allowedOrigin}`);
      expect(gateRes.text).toContain('site-key');

      jest.spyOn(axios, 'post').mockResolvedValue({
        data: { success: true, action: 'chefs_submit', hostname: 'localhost', cdata: publicForm },
      });
      await request(app).post(`${path}/turnstile`).send({ token: 'cf-token', origin: 'https://evil.example' }).expect(403);

      const verifyRes = await request(app).post(`${path}/turnstile`).send({ token: 'cf-token', origin: allowedOrigin }).expect(200);
      expect(verifyRes.body.verified).toBe(true);
      const { proof } = verifyRes.body;
      expect(typeof proof).toBe('string');

      await request(app).get(`${path}/schema`).set('Origin', allowedOrigin).set('X-Chefs-Turnstile-Proof', proof).expect(200);
      await request(app).post(`${path}/submit`).set('Origin', allowedOrigin).set('X-Chefs-Turnstile-Proof', proof).send(body).expect(201);
      expect(formService.createSubmission).toHaveBeenCalledWith(
        'version-1',
        expect.anything(),
        expect.anything(),
        expect.objectContaining({
          ownUploadsOnly: true,
          turnstileProof: expect.objectContaining({ origin: allowedOrigin, sub: 'public' }),
        })
      );

      jest.spyOn(fileService, 'deleteUnsubmittedUpload').mockResolvedValue();
      await request(app).delete(`${path}/files/${fileId}`).set('Origin', allowedOrigin).set('X-Chefs-Turnstile-Proof', proof).expect(202);

      formService.readPublishedForm.mockResolvedValueOnce({
        id: publicForm,
        name: 'Form',
        active: true,
        identityProviders: [{ code: 'public' }],
        versions: [{ id: 'version-1', schema: fileSchema }],
      });
      jest.spyOn(fileController, 'create').mockImplementationOnce((_req, res) => res.status(201).json({ id: fileId }));
      await request(app).post(`${path}/files`).set('Origin', allowedOrigin).set('X-Chefs-Turnstile-Proof', proof).expect(201);
      expect(mockUploads).toEqual([publicForm]);
    });

    it('renders unavailable HTML on turnstile-gate when Turnstile credentials are missing', async () => {
      const getConfig = config.get.bind(config);
      config.get.mockImplementation((key) => (key === 'turnstile' ? { siteKey: '', secretKey: '', hostnames: '' } : getConfig(key)));
      const gateRes = await request(app).get(`${path}/turnstile-gate`).query({ origin: allowedOrigin }).expect(200);
      expect(gateRes.headers['content-type']).toMatch(/text\/html/);
      expect(gateRes.text).toContain('"unavailable":true');
    });

    it('allows exempted forms without proof and marks gate as not required', async () => {
      featureService.isAllowed.mockResolvedValue(false);
      await request(app).get(`${path}/schema`).set('Origin', allowedOrigin).expect(200);
      const gateRes = await request(app).get(`${path}/turnstile-gate`).query({ origin: allowedOrigin }).expect(200);
      expect(gateRes.text).toContain('"required":false');
    });
  });

  describe('GET /:formId/schema', () => {
    it('returns the schema for a Public form on an allowed origin', async () => {
      const res = await request(app).get(`/webcomponents/v1/public/${publicForm}/schema?active=false`).set('Origin', allowedOrigin);
      expect(res.statusCode).toBe(200);
      expect(res.body.schema).toEqual(schema);
      expect(res.headers.vary).toMatch(/Origin/);
      expect(formService.readPublishedForm).toHaveBeenCalledWith(publicForm);
      expect(webcomponentSettingsService.readAllowedOrigins).toHaveBeenCalledWith(publicForm);
    });

    it('returns only the form fields the web component reads', async () => {
      formService.readPublishedForm.mockImplementationOnce(async (formId) => ({
        id: formId,
        name: 'Form',
        showSubmissionConfirmation: true,
        hideSubmissionContentOnSuccess: true,
        submissionReceivedEmails: ['owner@example.com'],
        createdBy: 'JDOE@idir',
        updatedBy: 'ASMITH@idir',
        identityProviders: [{ code: 'public', createdBy: 'migration-002' }],
        versions: [{ id: 'version-1', createdBy: 'JDOE@idir', updatedBy: 'ASMITH@idir', schema }],
      }));
      const res = await request(app).get(`/webcomponents/v1/public/${publicForm}/schema`).set('Origin', allowedOrigin);
      expect(res.statusCode).toBe(200);
      expect(res.body).toEqual({
        form: { name: 'Form', showSubmissionConfirmation: true, hideSubmissionContentOnSuccess: true, identityProviders: [{ code: 'public' }] },
        schema,
      });
    });

    it('matches the origin after normalising case and default port', async () => {
      const res = await request(app).get(`/webcomponents/v1/public/${publicForm}/schema`).set('Origin', 'https://WWW.Example.com:443');
      expect(res.statusCode).toBe(200);
    });

    it('returns 404 for a form that does not use the Public identity provider', async () => {
      const res = await request(app).get(`/webcomponents/v1/public/${loginForm}/schema`).set('Origin', allowedOrigin);
      expect(res.statusCode).toBe(404);
      expectNoHandler();
    });

    it('returns 404 for an unknown form', async () => {
      const res = await request(app).get('/webcomponents/v1/public/55555555-5555-4555-8555-555555555555/schema').set('Origin', allowedOrigin);
      expect(res.statusCode).toBe(404);
    });

    it.each([
      ['an origin that is not allowed', 'https://evil.example.org'],
      ['an allowed host over http', 'http://www.example.com'],
      ['an opaque origin', 'null'],
    ])('returns 403 for %s', async (_name, origin) => {
      const res = await request(app).get(`/webcomponents/v1/public/${publicForm}/schema`).set('Origin', origin);
      expect(res.statusCode).toBe(403);
      expect(res.body).toEqual({ detail: 'This website is not allowed to embed this form.' });
      expectNoHandler();
    });

    it('returns 403 when the request has no Origin', async () => {
      const res = await request(app).get(`/webcomponents/v1/public/${publicForm}/schema`);
      expect(res.statusCode).toBe(403);
    });

    it('returns 403 when the form has no allowed origins', async () => {
      const res = await request(app).get(`/webcomponents/v1/public/${noOriginsForm}/schema`).set('Origin', allowedOrigin);
      expect(res.statusCode).toBe(403);
    });

    it.each([
      ['a host Bearer token', { Authorization: 'Bearer host.app.token' }],
      ['an API key', { Authorization: `Basic ${wrongApiKey}` }],
      ['a gateway token', { 'X-Chefs-Gateway-Token': 'not-a-real-token' }],
    ])('ignores %s and keeps it from the handler', async (_name, headers) => {
      jest.spyOn(publicController, 'readFormSchema');
      const res = await request(app).get(`/webcomponents/v1/public/${publicForm}/schema`).set('Origin', allowedOrigin).set(headers);
      expect(res.statusCode).toBe(200);
      const [req] = publicController.readFormSchema.mock.calls[0];
      expect(req.headers).not.toHaveProperty('authorization');
      expect(req.headers).not.toHaveProperty('x-chefs-gateway-token');
    });
  });

  describe('query parameters naming another resource', () => {
    const submittedFile = '77777777-7777-4777-8777-777777777777';
    const publicSubmission = '88888888-8888-4888-8888-888888888888';

    beforeEach(() => {
      // A file and a submission that belong to the Public form, which allows the origin
      jest.spyOn(fileService, 'read').mockResolvedValue({ id: submittedFile, formSubmissionId: publicSubmission });
      jest.spyOn(submissionService, 'read').mockResolvedValue({
        submission: { id: publicSubmission },
        form: { id: publicForm, identityProviders: [{ code: 'public' }] },
        version: {},
      });
    });

    it.each([
      ['GET', `/webcomponents/v1/public/${loginForm}/schema?fileId=${submittedFile}`],
      ['POST', `/webcomponents/v1/public/${loginForm}/submit?fileId=${submittedFile}`],
      ['GET', `/webcomponents/v1/public/${loginForm}/schema?submissionId=${publicSubmission}`],
      ['POST', `/webcomponents/v1/public/${loginForm}/submit?submissionId=${publicSubmission}`],
    ])('%s %s still checks the form in the path', async (method, url) => {
      const res = await request(app)[method.toLowerCase()](url).set('Origin', allowedOrigin).send(body);
      expect(res.statusCode).toBe(404);
      expectNoHandler();
      expect(formService.createSubmission).not.toHaveBeenCalled();
    });
  });

  describe('POST /:formId/submit', () => {
    const submit = (formId, payload = body) => request(app).post(`/webcomponents/v1/public/${formId}/submit`).set('Origin', allowedOrigin).send(payload);

    it('creates a submission and returns only its id, confirmation id, time and draft flag', async () => {
      const res = await submit(publicForm);
      expect(res.statusCode).toBe(201);
      expect(res.body).toEqual({ id: '44444444-4444-4444-8444-444444444444', confirmationId: '44444444', createdAt: '2026-10-23T00:00:00.000Z', draft: false });
      expect(formService.createSubmission).toHaveBeenCalledWith(
        'version-1',
        { submission: { data: body.submission.data }, draft: false },
        expect.objectContaining({ public: true }),
        { ownUploadsOnly: true }
      );
    });

    it('always stores the submission as final', async () => {
      await submit(publicForm, { ...body, draft: true });
      expect(formService.createSubmission).toHaveBeenCalledWith('version-1', expect.objectContaining({ draft: false }), expect.anything(), expect.anything());
    });

    it('takes only the submission data and metadata from the request', async () => {
      const metadata = { timezone: 'America/Vancouver' };
      await submit(publicForm, { submission: { data: body.submission.data, metadata, state: 'x' }, updatedAt: '2000-01-01', deleted: true, queuedAt: 'now' });
      expect(formService.createSubmission).toHaveBeenCalledWith(
        'version-1',
        { submission: { data: body.submission.data, metadata }, draft: false },
        expect.anything(),
        expect.anything()
      );
    });

    it('submits as the anonymous user when a host passes its own token', async () => {
      const res = await request(app).post(`/webcomponents/v1/public/${publicForm}/submit`).set('Origin', allowedOrigin).set('Authorization', 'Bearer host.app.token').send(body);
      expect(res.statusCode).toBe(201);
      expect(formService.createSubmission).toHaveBeenCalledWith('version-1', expect.anything(), expect.objectContaining({ public: true, id: 'public-user-id' }), expect.anything());
    });

    it('submits data that references files, linking only uploads made here for this form', async () => {
      const data = { upload: [{ data: { id: '66666666-6666-4666-8666-666666666666' } }] };
      const res = await submit(publicForm, { submission: { data } });
      expect(res.statusCode).toBe(201);
      expect(formService.createSubmission).toHaveBeenCalledWith('version-1', { submission: { data }, draft: false }, expect.anything(), { ownUploadsOnly: true });
    });

    it.each([[{}], [{ submission: {} }], [{ submission: { data: 'text' } }], [{ submission: { data: [{ name: 'Ada' }] } }]])('returns 400 for body %p', async (payload) => {
      const res = await submit(publicForm, payload);
      expect(res.statusCode).toBe(400);
      expect(formService.createSubmission).not.toHaveBeenCalled();
    });

    it('returns 400 when the form has no published version', async () => {
      formService.readPublishedForm.mockResolvedValueOnce({ id: publicForm, active: true, identityProviders: [{ code: 'public' }], versions: [] });
      const res = await submit(publicForm);
      expect(res.statusCode).toBe(400);
      expect(formService.createSubmission).not.toHaveBeenCalled();
    });

    it('returns 404 for a form that does not use the Public identity provider', async () => {
      const res = await submit(loginForm);
      expect(res.statusCode).toBe(404);
      expect(formService.createSubmission).not.toHaveBeenCalled();
    });

    it('returns 403 for an origin that is not allowed', async () => {
      const res = await request(app).post(`/webcomponents/v1/public/${publicForm}/submit`).set('Origin', 'https://evil.example.org').send(body);
      expect(res.statusCode).toBe(403);
      expect(formService.createSubmission).not.toHaveBeenCalled();
    });
  });
  describe('POST /:formId/files', () => {
    const upload = (formId, origin = allowedOrigin) =>
      request(app).post(`/webcomponents/v1/public/${formId}/files`).set('Origin', origin).set('Authorization', 'Bearer host.app.token');

    beforeEach(() => {
      formService.readPublishedForm.mockImplementation(async (formId) => ({
        id: formId,
        active: true,
        identityProviders: forms[formId].identityProviders,
        versions: [{ id: 'version-1', schema: fileSchema }],
      }));
      jest.spyOn(fileController, 'create').mockImplementation(async (_req, res) => res.status(201).json({ id: 'file-1' }));
    });

    it('stores an upload for a Public form with a file upload field, recorded against that form', async () => {
      const res = await upload(publicForm);
      expect(res.statusCode).toBe(201);
      expect(mockUploads).toEqual([publicForm]);
      const [req, , , formId] = fileController.create.mock.calls[0];
      expect(formId).toBe(publicForm);
      expect(req.file).toEqual({ originalname: 'evidence.pdf' });
      expect(req.currentUser).toEqual(expect.objectContaining({ public: true }));
      expect(req.headers).not.toHaveProperty('authorization');
    });

    it('returns 403 without reading the body for a form without a file upload field', async () => {
      formService.readPublishedForm.mockResolvedValueOnce({ id: publicForm, active: true, identityProviders: [{ code: 'public' }], versions: [{ id: 'version-1', schema }] });
      const res = await upload(publicForm);
      expect(res.statusCode).toBe(403);
      expect(res.body).toEqual({ detail: 'This form does not accept file uploads.' });
      expect(mockUploads).toEqual([]);
      expect(fileController.create).not.toHaveBeenCalled();
    });

    it('returns 403 without reading the body for an origin that is not allowed', async () => {
      const res = await upload(publicForm, 'https://evil.example.org');
      expect(res.statusCode).toBe(403);
      expect(mockUploads).toEqual([]);
      expect(fileController.create).not.toHaveBeenCalled();
    });

    it('returns 404 without reading the body for a form that does not use the Public identity provider', async () => {
      const res = await upload(loginForm);
      expect(res.statusCode).toBe(404);
      expect(mockUploads).toEqual([]);
      expect(fileController.create).not.toHaveBeenCalled();
    });

    it('counts every upload against the anonymous upload limit, with the passed-along token already stripped', async () => {
      await upload(publicForm);
      await upload(loginForm);
      expect(mockLimitAnonymousUploads).toHaveBeenCalledTimes(2);
      for (const [req] of mockLimitAnonymousUploads.mock.calls) expect(req.headers).not.toHaveProperty('authorization');
    });

    it('returns 429 without loading the form or reading the body when the limit is reached', async () => {
      mockLimitAnonymousUploads.mockImplementationOnce((_req, _res, next) => next(Object.assign(new Error('Too many file uploads. Please try again later.'), { status: 429 })));
      const res = await upload(publicForm);
      expect(res.statusCode).toBe(429);
      expect(formService.readPublishedForm).not.toHaveBeenCalled();
      expect(mockUploads).toEqual([]);
      expect(fileController.create).not.toHaveBeenCalled();
    });
  });

  describe('/:formId/files/:fileId', () => {
    const fileId = '66666666-6666-4666-8666-666666666666';
    const fileUrl = `/webcomponents/v1/public/${publicForm}/files/${fileId}`;

    beforeEach(() => {
      jest.spyOn(fileService, 'findByIds');
      jest.spyOn(fileController, 'read').mockImplementation(async (_req, res) => res.status(200).send('file'));
      jest.spyOn(fileService, 'deleteUnsubmittedUpload').mockResolvedValue();
    });

    it('never serves an upload for download, even an unsubmitted one for the form on an allowed origin', async () => {
      const res = await request(app).get(fileUrl).set('Origin', allowedOrigin);
      expect(res.statusCode).toBe(404);
      expect(formService.readPublishedForm).not.toHaveBeenCalled();
      expect(fileService.findByIds).not.toHaveBeenCalled();
      expect(fileController.read).not.toHaveBeenCalled();
    });

    it('deletes an unsubmitted upload for the form', async () => {
      const res = await request(app).delete(fileUrl).set('Origin', allowedOrigin);
      expect(res.statusCode).toBe(202);
      expect(fileService.deleteUnsubmittedUpload).toHaveBeenCalledWith(fileId, publicForm);
    });

    it('returns 404 when the delete finds no unsubmitted upload for the form', async () => {
      fileService.deleteUnsubmittedUpload.mockRejectedValue(Object.assign(new Error('File not found.'), { status: 404, detail: 'File not found.' }));
      const res = await request(app).delete(fileUrl).set('Origin', allowedOrigin);
      expect(res.statusCode).toBe(404);
      expect(res.body).toEqual({ detail: 'File not found.' });
    });

    it('returns 403 for deleting on an origin that is not allowed', async () => {
      const res = await request(app).delete(fileUrl).set('Origin', 'https://evil.example.org');
      expect(res.statusCode).toBe(403);
      expect(fileService.deleteUnsubmittedUpload).not.toHaveBeenCalled();
    });

    it('returns 404 for deleting on a form that does not use the Public identity provider', async () => {
      const res = await request(app).delete(`/webcomponents/v1/public/${loginForm}/files/${fileId}`).set('Origin', allowedOrigin);
      expect(res.statusCode).toBe(404);
      expect(fileService.deleteUnsubmittedUpload).not.toHaveBeenCalled();
    });

    it('returns 400 for deleting a file id that is not a UUID', async () => {
      const res = await request(app).delete(`/webcomponents/v1/public/${publicForm}/files/not-a-uuid`).set('Origin', allowedOrigin);
      expect(res.statusCode).toBe(400);
      expect(fileService.deleteUnsubmittedUpload).not.toHaveBeenCalled();
    });
  });
});
