const request = require('supertest');
const uuid = require('uuid');

const { expressHelper } = require('../../common/helper');
const { connect, newTag, insertForm, insertSubmission, removeRows } = require('../common/dbFixture');
const cdogsService = require('../../../src/components/cdogsService');
const cdogsV3Service = require('../../../src/components/cdogsV3Service');
const featureService = require('../../../src/forms/feature/service');

//
// Document generation requests against a real database: routing, access
// checks, template lookup and generator selection run for real. The CDOGS
// HTTP clients are stubbed so the request body they would send can be read.
//

const PREFIX = 'it-templateRender-';
const TAG = newTag(PREFIX);

const options = { convertTo: 'pdf', overwrite: true, reportName: 'report' };
const template = { content: Buffer.from('Hello {d.name}').toString('base64'), encodingType: 'base64', fileType: 'txt' };
const rendered = { data: Buffer.from('document'), headers: { 'content-type': 'application/pdf' }, status: 200 };

const v3Enabled = featureService.isEnabled('documentGenerationV3');

let knex;
let forms;
let submissionId;
let templateId;
let formRequest;
let submissionRequest;

const sentBody = (client) => {
  expect(client.axios.post).toHaveBeenCalledTimes(1);
  return client.axios.post.mock.calls[0][1];
};

beforeAll(async () => {
  knex = connect();

  jest.spyOn(cdogsService.axios, 'post').mockResolvedValue(rendered);
  jest.spyOn(cdogsV3Service.axios, 'post').mockResolvedValue(rendered);

  await removeRows(knex, PREFIX);

  forms = {
    v2: await insertForm(knex, TAG, { enableSubmissionUrlSharing: true }),
    v3: await insertForm(knex, TAG, { enableSubmissionUrlSharing: true }),
  };
  submissionId = await insertSubmission(knex, TAG, forms.v2.versionId, { data: { name: 'Jane' } });

  templateId = uuid.v4();
  await knex('document_template').insert({ id: templateId, formId: forms.v2.formId, filename: 'letter.txt', template: Buffer.from(template.content), createdBy: TAG });

  const v3Flag = await knex('feature_flag').select('id').where('code', 'documentGenerationV3').first();
  await knex('feature_flag_form').insert({ id: uuid.v4(), featureFlagId: v3Flag.id, formId: forms.v3.formId, createdBy: TAG });

  formRequest = request(expressHelper('/forms', require('../../../src/forms/form/routes')));
  submissionRequest = request(expressHelper('/submissions', require('../../../src/forms/submission/routes')));
});

afterAll(async () => {
  try {
    if (knex) await removeRows(knex, TAG);
  } finally {
    jest.restoreAllMocks();
    if (knex) await knex.destroy();
  }
});

const draftBody = {
  template: { options: { ...options, other: 'x' }, template: { ...template, other: 'x' }, other: 'x' },
  submission: { data: { name: 'Jane' } },
  other: 'x',
};

describe('draft render', () => {
  it('sends only data, options and template', async () => {
    const response = await formRequest.post(`/forms/${forms.v2.formId}/template/render`).send(draftBody);

    expect(response.status).toBe(200);
    expect(sentBody(cdogsService)).toEqual({ options, template, data: { name: 'Jane' } });
    expect(cdogsV3Service.axios.post).not.toHaveBeenCalled();
  });

  (v3Enabled ? it : it.skip)('sends only data, options and template to the v3 generator', async () => {
    const response = await formRequest.post(`/forms/${forms.v3.formId}/template/render`).send(draftBody);

    expect(response.status).toBe(200);
    expect(sentBody(cdogsV3Service)).toEqual({ options, template, data: { name: 'Jane' } });
    expect(cdogsService.axios.post).not.toHaveBeenCalled();
  });
});

describe('submission render', () => {
  it('sends only the stored template, options and submission data', async () => {
    const response = await submissionRequest
      .get(`/submissions/${submissionId}/template/${templateId}/render`)
      .send({ options: { ...options, other: 'x' }, template: { content: 'x' }, other: 'x' });

    expect(response.status).toBe(200);
    expect(sentBody(cdogsService)).toEqual({
      data: expect.objectContaining({ name: 'Jane' }),
      options: { convertTo: 'pdf', overwrite: true, reportName: 'letter' },
      template,
    });
  });

  it('sends only the uploaded template, options and submission data', async () => {
    const response = await submissionRequest
      .post(`/submissions/${submissionId}/template/render`)
      .send({ options: { ...options, other: 'x' }, template: { ...template, other: 'x' }, other: 'x' });

    expect(response.status).toBe(200);
    expect(sentBody(cdogsService)).toEqual({ data: expect.objectContaining({ name: 'Jane' }), options, template });
  });
});
