const { getMockReq, getMockRes } = require('@jest-mock/express');
const uuid = require('uuid');

const controller = require('../../../../src/forms/form/controller');
const exportService = require('../../../../src/forms/form/exportService');
const service = require('../../../../src/forms/form/service');
const docGenService = require('../../../../src/components/docGenService');
const emailService = require('../../../../src/forms/email/emailService');
const fileService = require('../../../../src/forms/file/service');
const submissionTokenService = require('../../../../src/components/submissionTokenService');

// Various strings that should produce 400 errors when used as UUIDs.
const testCases400 = [[''], ['undefined'], ['{{oops}}'], [uuid.v4() + '.']];

//
// Mock out all happy-path service calls.
//

const req = {
  params: { formId: 'bd4dcf26-65bd-429b-967f-125500bfd8a4' },
  query: {
    type: 'submissions',
    draft: false,
    deleted: false,
    version: 1,
  },
  body: {},
  currentUser: {},
  headers: {
    referer: '',
  },
};

afterEach(() => {
  jest.restoreAllMocks();
});

describe('form controller', () => {
  it('should get all form and submissions fields for CSV export', async () => {
    const formFields = [
      'form.confirmationId',
      'form.formName',
      'form.version',
      'form.createdAt',
      'form.fullName',
      'form.username',
      'form.email',
      'fishermansName',
      'email',
      'forWhichBcLakeRegionAreYouCompletingTheseQuestions',
      'didYouFishAnyBcLakesThisYear',
      'oneRowPerLake',
      'oneRowPerLake.lakeName',
      'oneRowPerLake.closestTown',
      'oneRowPerLake.numberOfDays',
      'oneRowPerLake.dataGrid',
      'oneRowPerLake.dataGrid.fishType',
      'oneRowPerLake.dataGrid.numberCaught',
      'oneRowPerLake.dataGrid.numberKept',
    ];

    exportService.fieldsForCSVExport = jest.fn().mockReturnValue(formFields);

    await controller.readFieldsForCSVExport(req, {}, jest.fn());
    expect(exportService.fieldsForCSVExport).toBeCalledTimes(1);
  });

  it('should not continue with export if there are no submissions', async () => {
    const exportServiceSpy = jest.spyOn(exportService, 'export');
    const formatDataSpy = jest.spyOn(exportService, '_formatData');
    exportService._exportType = jest.fn().mockReturnValue('submissions');
    exportService._exportFormat = jest.fn().mockReturnValue('json');
    exportService._getForm = jest.fn().mockReturnValue({ id: '1111' });
    exportService._getSubmissions = jest.fn().mockReturnValue([]);

    await controller.export(req, {}, jest.fn());
    expect(exportServiceSpy).toBeCalledTimes(1);
    expect(exportService._getForm).toBeCalledTimes(1);
    expect(exportService._getSubmissions).toBeCalledTimes(1);
    expect(formatDataSpy).toBeCalledTimes(1);
  });
});

describe('readFormFields', () => {
  it('returns the version metadata and strips the submit field', async () => {
    service.readFormFields = jest.fn().mockResolvedValue({
      versionId: 'v1',
      published: true,
      versions: [{ id: 'v1', version: 1, published: true }],
      fields: ['simpletextfield', 'submit'],
    });
    const { res, next } = getMockRes();

    await controller.readFormFields(getMockReq(req), res, next);

    expect(service.readFormFields).toBeCalledWith(req.params.formId);
    expect(res.json).toBeCalledWith({
      versionId: 'v1',
      published: true,
      versions: [{ id: 'v1', version: 1, published: true }],
      fields: ['simpletextfield'],
    });
    expect(next).not.toBeCalled();
  });
});

describe('createForm', () => {
  it('should call service.createForm with body, currentUser, and headers and return 201', async () => {
    // Arrange
    const mockResponse = { id: uuid.v4(), formName: 'Test Form' };
    service.createForm = jest.fn().mockResolvedValue(mockResponse);
    const req = getMockReq({
      body: { formName: 'Test Form' },
      currentUser: { sub: 'test-user' },
      headers: { authorization: 'Bearer token' },
    });
    const { res, next } = getMockRes();

    // Act
    await controller.createForm(req, res, next);

    // Assert
    expect(service.createForm).toBeCalledWith(req.body, req.currentUser, req.headers);
    expect(res.status).toBeCalledWith(201);
    expect(res.json).toBeCalledWith(mockResponse);
  });

  it('should forward service errors for handling elsewhere', async () => {
    // Arrange
    const error = new Error('create form failed');
    service.createForm = jest.fn().mockRejectedValue(error);
    const req = getMockReq({
      body: { formName: 'Test Form' },
      currentUser: { sub: 'test-user' },
      headers: { authorization: 'Bearer token' },
    });
    const { res, next } = getMockRes();

    // Act
    await controller.createForm(req, res, next);

    // Assert
    expect(service.createForm).toBeCalledWith(req.body, req.currentUser, req.headers);
    expect(next).toBeCalledWith(error);
  });
});

describe('listFormSubmissions', () => {
  const formId = uuid.v4();
  const mockResponse = {
    results: [
      {
        confirmationId: 'ABC1234',
      },
    ],
  };

  it('should 200 if the formId is valid', async () => {
    // Arrange
    service.listFormSubmissions = jest.fn().mockReturnValue(mockResponse);
    const req = getMockReq({ params: { formId: formId } });
    const { res, next } = getMockRes();

    // Act
    await controller.listFormSubmissions(req, res, next);

    // Assert
    expect(service.listFormSubmissions).toBeCalled();
    expect(res.status).toBeCalledWith(200);
    expect(res.json).toBeCalledWith(mockResponse);
  });

  it('should 400 if the formId is missing', async () => {
    // Arrange
    const req = getMockReq({ params: {} });
    const { res, next } = getMockRes();

    // Act
    await controller.listFormSubmissions(req, res, next);

    // Assert
    expect(service.listFormSubmissions).toBeCalledTimes(0);
    expect(res.status).toBeCalledWith(400);
    expect(res.json).toBeCalledWith({ detail: 'Bad formId "undefined".' });
  });

  test.each(testCases400)('should 400 if the formId is "%s"', async (eachFormId) => {
    // Arrange
    const req = getMockReq({ params: { formId: eachFormId } });
    const { res, next } = getMockRes();

    // Act
    await controller.listFormSubmissions(req, res, next);

    // Assert
    expect(service.listFormSubmissions).toBeCalledTimes(0);
    expect(res.status).toBeCalledWith(400);
    expect(res.json).toBeCalledWith({ detail: `Bad formId "${eachFormId}".` });
  });

  it('should forward service errors for handling elsewhere', async () => {
    // Arrange
    const error = new Error();
    service.listFormSubmissions = jest.fn(() => {
      throw error;
    });
    const req = getMockReq({ params: { formId: formId } });
    const { res, next } = getMockRes();

    // Act
    await controller.listFormSubmissions(req, res, next);

    // Assert
    expect(service.listFormSubmissions).toBeCalled();
    expect(next).toBeCalledWith(error);
  });
});

describe('readFormOptions', () => {
  const formId = uuid.v4();
  const mockReadResponse = {
    form: {
      id: formId,
    },
  };

  it('should 200 if the formId is valid', async () => {
    // Arrange
    service.readFormOptions = jest.fn().mockReturnValue(mockReadResponse);
    const req = getMockReq({ params: { formId: formId } });
    const { res, next } = getMockRes();

    // Act
    await controller.readFormOptions(req, res, next);

    // Assert
    expect(service.readFormOptions).toBeCalled();
    expect(res.status).toBeCalledWith(200);
    expect(res.json).toBeCalledWith(mockReadResponse);
  });

  it('should 400 if the formId is missing', async () => {
    // Arrange
    const req = getMockReq({ params: {} });
    const { res, next } = getMockRes();

    // Act
    await controller.readFormOptions(req, res, next);

    // Assert
    expect(service.readFormOptions).toBeCalledTimes(0);
    expect(res.status).toBeCalledWith(400);
    expect(res.json).toBeCalledWith({ detail: 'Bad formId "undefined".' });
  });

  test.each(testCases400)('should 400 if the formId is "%s"', async (eachFormId) => {
    // Arrange
    const req = getMockReq({ params: { formId: eachFormId } });
    const { res, next } = getMockRes();

    // Act
    await controller.readFormOptions(req, res, next);

    // Assert
    expect(service.readFormOptions).toBeCalledTimes(0);
    expect(res.status).toBeCalledWith(400);
    expect(res.json).toBeCalledWith({ detail: `Bad formId "${eachFormId}".` });
  });

  it('should forward service errors for handling elsewhere', async () => {
    // Arrange
    const error = new Error();
    service.readFormOptions = jest.fn(() => {
      throw error;
    });
    const req = getMockReq({ params: { formId: formId } });
    const { res, next } = getMockRes();

    // Act
    await controller.readFormOptions(req, res, next);

    // Assert
    expect(service.readFormOptions).toBeCalled();
    expect(next).toBeCalledWith(error);
  });
});

describe('draftTemplateUploadAndRender', () => {
  const formId = uuid.v4();
  const validBody = {
    template: {
      options: { convertTo: 'pdf', overwrite: true, reportName: 'draft' },
      template: { content: 'base64content', encodingType: 'base64', fileType: 'txt' },
      other: 'x',
    },
    submission: {
      data: { simpletextfield: 'firstName lastName' },
    },
  };
  const expectedTemplateBody = {
    options: validBody.template.options,
    template: validBody.template.template,
    data: validBody.submission.data,
  };
  const mockResponse = {
    data: {},
    headers: { 'content-disposition': 'attachment; filename=draft.pdf' },
    status: 200,
  };

  it('should pass the form id and template body to docGenService and stream the result', async () => {
    docGenService.templateUploadAndRender = jest.fn().mockResolvedValue(mockResponse);
    const req = getMockReq({ params: { formId }, body: validBody, currentUser: { tenantId: 'tenant-1' } });
    const { res, next } = getMockRes();

    await controller.draftTemplateUploadAndRender(req, res, next);

    expect(docGenService.templateUploadAndRender).toBeCalledTimes(1);
    expect(docGenService.templateUploadAndRender).toBeCalledWith(
      expect.objectContaining({
        formId,
        tenantId: 'tenant-1',
        templateBody: expectedTemplateBody,
      })
    );
    expect(res.status).toBeCalledWith(200);
    expect(res.set).toBeCalledWith(
      expect.objectContaining({
        'Content-Disposition': 'attachment; filename=draft.pdf',
        'X-Content-Type-Options': 'nosniff',
      })
    );
    expect(res.send).toBeCalledTimes(1);
  });

  it('should default the Content-Disposition when none is returned', async () => {
    const response = { ...mockResponse, headers: {} };
    docGenService.templateUploadAndRender = jest.fn().mockResolvedValue(response);
    const req = getMockReq({ params: { formId }, body: validBody, currentUser: {} });
    const { res, next } = getMockRes();

    await controller.draftTemplateUploadAndRender(req, res, next);

    expect(res.set).toBeCalledWith(expect.objectContaining({ 'Content-Disposition': 'attachment' }));
    expect(res.status).toBeCalledWith(200);
  });

  it('should forward errors to next', async () => {
    docGenService.templateUploadAndRender = jest.fn().mockReturnValue(mockResponse);
    const req = getMockReq({ params: { formId } }); // missing body -> throws when reading submission.data
    const { res, next } = getMockRes();

    await controller.draftTemplateUploadAndRender(req, res, next);

    expect(docGenService.templateUploadAndRender).toBeCalledTimes(0);
    expect(res.send).toBeCalledTimes(0);
    expect(next).toBeCalledWith(expect.any(TypeError));
  });
});

describe('createSubmission access token attachment', () => {
  const formIdLocal = uuid.v4();
  const formVersionId = uuid.v4();
  const submissionId = uuid.v4();
  const createdSubmission = { id: submissionId, formVersionId };

  const buildReq = ({ isPublic = true, draft = false } = {}) =>
    getMockReq({
      params: { formId: formIdLocal, formVersionId },
      body: { draft },
      currentUser: { public: isPublic, id: uuid.v4(), usernameIdp: 'public' },
      headers: { referer: '' },
    });

  beforeEach(() => {
    service.readFormIdentityProviders = jest.fn().mockResolvedValue({ id: formIdLocal, identityProviders: [] });
    service.createSubmission = jest.fn().mockResolvedValue(createdSubmission);
    emailService.submissionReceived = jest.fn().mockResolvedValue(undefined);
    fileService.moveSubmissionFiles = jest.fn().mockResolvedValue(undefined);
  });

  test('on a sharing-off public form for an anonymous submitter, response includes _accessToken that verifies for the submission id', async () => {
    service.readForm = jest.fn().mockResolvedValue({
      id: formIdLocal,
      enableSubmissionUrlSharing: false,
      identityProviders: [{ code: 'public' }],
    });
    const req = buildReq();
    const { res, next } = getMockRes();

    await controller.createSubmission(req, res, next);

    expect(res.status).toBeCalledWith(201);
    const body = res.json.mock.calls[0][0];
    expect(body.id).toBe(submissionId);
    expect(typeof body._accessToken).toBe('string');
    expect(submissionTokenService.verify(body._accessToken, submissionId)).toBe(true);
  });

  test('does not attach _accessToken when the form has enableSubmissionUrlSharing on', async () => {
    service.readForm = jest.fn().mockResolvedValue({
      id: formIdLocal,
      enableSubmissionUrlSharing: true,
      identityProviders: [{ code: 'public' }],
    });
    const req = buildReq();
    const { res, next } = getMockRes();

    await controller.createSubmission(req, res, next);

    const body = res.json.mock.calls[0][0];
    expect(body._accessToken).toBeUndefined();
  });

  test('does not attach _accessToken for authenticated submitters', async () => {
    service.readForm = jest.fn();
    const req = buildReq({ isPublic: false });
    const { res, next } = getMockRes();

    await controller.createSubmission(req, res, next);

    expect(service.readForm).not.toBeCalled();
    const body = res.json.mock.calls[0][0];
    expect(body._accessToken).toBeUndefined();
  });

  test('does not attach _accessToken for drafts', async () => {
    service.readForm = jest.fn();
    const req = buildReq({ draft: true });
    const { res, next } = getMockRes();

    await controller.createSubmission(req, res, next);

    expect(service.readForm).not.toBeCalled();
    const body = res.json.mock.calls[0][0];
    expect(body._accessToken).toBeUndefined();
  });

  test('does not mutate the service-layer submission object', async () => {
    service.readForm = jest.fn().mockResolvedValue({
      id: formIdLocal,
      enableSubmissionUrlSharing: false,
      identityProviders: [{ code: 'public' }],
    });
    const req = buildReq();
    const { res, next } = getMockRes();

    await controller.createSubmission(req, res, next);

    expect(createdSubmission._accessToken).toBeUndefined();
  });
});

describe('readForm tenancy', () => {
  const config = require('config');
  const realGet = config.get.bind(config);

  function withTenantFeature(enabled) {
    jest.spyOn(config, 'get').mockImplementation((key) => (key === 'cstar.tenantFeatureEnabled' ? enabled : realGet(key)));
  }

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('runs the tenancy lookup in parallel with readForm when the tenant feature is on', async () => {
    withTenantFeature(true);
    const order = [];
    service.readForm = jest.fn().mockImplementation(async () => {
      order.push('readForm:start');
      await new Promise((resolve) => setTimeout(resolve, 5));
      order.push('readForm:end');
      return { id: 'f1', name: 'Form' };
    });
    service.readFormTenancy = jest.fn().mockImplementation(async () => {
      order.push('tenancy:start');
      return { tenantId: 't1', migration: { migratedBy: 'X@idir' } };
    });
    const req = getMockReq({ params: { formId: 'f1' }, query: {} });
    const { res, next } = getMockRes();

    await controller.readForm(req, res, next);

    // Both started before readForm finished.
    expect(order.indexOf('tenancy:start')).toBeLessThan(order.indexOf('readForm:end'));
    expect(res.json).toHaveBeenCalledWith({ id: 'f1', name: 'Form', tenantId: 't1', migration: { migratedBy: 'X@idir' } });
  });

  it('skips the tenancy lookup when the tenant feature is off but keeps the response shape', async () => {
    withTenantFeature(false);
    service.readForm = jest.fn().mockResolvedValue({ id: 'f1', name: 'Form' });
    service.readFormTenancy = jest.fn();
    const req = getMockReq({ params: { formId: 'f1' }, query: {} });
    const { res, next } = getMockRes();

    await controller.readForm(req, res, next);

    expect(service.readFormTenancy).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledWith({ id: 'f1', name: 'Form', tenantId: null, migration: null });
  });
});
