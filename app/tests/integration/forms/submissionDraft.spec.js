const express = require('express');
const request = require('supertest');
const uuid = require('uuid');

const { connect, newTag, insertForm, insertUser, removeRows } = require('../common/dbFixture');
const jwtService = require('../../../src/components/jwtService');
const { eventStreamService } = require('../../../src/components/eventStreamService');
const emailService = require('../../../src/forms/email/emailService');
const eventService = require('../../../src/forms/event/eventService');
const submitToEmailJobService = require('../../../src/forms/feature/submitToEmail/jobService');
const fileService = require('../../../src/forms/file/service');
const { errorHandler } = require('../../../src/forms/common/middleware');

//
// Draft requests against a real database: login, form access checks, the API
// key lookup and the queries run for real. JWT signature verification, the
// file moves after a submission, and outbound notifications are stubbed.
//

const PREFIX = 'it-submissionDraft-';
const TAG = newTag(PREFIX);

let knex;
let appRequest;
let users;
let forms;
const tokens = {};

const rowsOf = (form) => knex('form_submission').where('formVersionId', form.versionId);
const bearer = (req) => req.set('Authorization', 'Bearer submitter');
const create = (form, draft, extra) => appRequest.post(`/forms/${form.formId}/versions/${form.versionId}/submissions`).send({ draft, submission: { data: { a: 1 } }, ...extra });

beforeAll(async () => {
  knex = connect();

  jest.spyOn(jwtService, '_verify').mockImplementation(async (token) => {
    if (!tokens[token]) throw new Error('unexpected token');
    return tokens[token];
  });
  jest.spyOn(fileService, 'moveSubmissionFiles').mockResolvedValue();
  jest.spyOn(eventService, 'formSubmissionEventReceived').mockResolvedValue();
  jest.spyOn(eventStreamService, 'onSubmit').mockResolvedValue();
  jest.spyOn(emailService, 'submissionReceived').mockResolvedValue();
  jest.spyOn(submitToEmailJobService, 'enqueueForSubmission').mockResolvedValue(null);

  await removeRows(knex, PREFIX);

  users = { submitter: await insertUser(knex, TAG, 'submitter') };
  tokens.submitter = users.submitter.payload;

  const app = express();
  app.use(express.json());
  app.use('/forms', require('../../../src/forms/form/routes'));
  app.use('/submissions', require('../../../src/forms/submission/routes'));
  app.use(errorHandler);
  appRequest = request(app);
});

beforeEach(async () => {
  const idps = ['idir'];
  forms = {
    on: await insertForm(knex, TAG, { idps, enableSubmitterDraft: true }),
    off: await insertForm(knex, TAG, { idps, enableSubmitterDraft: false }),
  };
});

afterAll(async () => {
  try {
    if (knex) await removeRows(knex, TAG);
  } finally {
    jest.restoreAllMocks();
    if (knex) await knex.destroy();
  }
});

describe('POST /forms/:formId/versions/:formVersionId/submissions', () => {
  it('saves a draft when the form has drafts on', async () => {
    const response = await bearer(create(forms.on, true));

    expect(response.status).toBe(201);
    expect(await rowsOf(forms.on)).toEqual([expect.objectContaining({ id: response.body.id, draft: true, createdBy: users.submitter.usernameIdp })]);
  });

  it('refuses a draft when the form has drafts off', async () => {
    const response = await bearer(create(forms.off, true));

    expect(response.status).toBe(403);
    expect(response.body).toMatchObject({ detail: 'This form does not allow saving drafts.', code: 'DRAFTS_DISABLED' });
    expect(await rowsOf(forms.off)).toEqual([]);
  });

  it('refuses a queued draft when the form has drafts off', async () => {
    await knex('form').where('id', forms.off.formId).update({ enableOfflineSubmission: true });

    const response = await bearer(create(forms.off, true, { queuedAt: new Date().toISOString() })).set('Dedup-Key', uuid.v4());

    expect(response.status).toBe(403);
    expect(response.body).toMatchObject({ detail: 'This form does not allow saving drafts.', code: 'DRAFTS_DISABLED' });
    expect(await rowsOf(forms.off)).toEqual([]);
  });

  it('answers a repeated request with the saved draft after the form turns drafts off', async () => {
    const dedupKey = uuid.v4();
    const first = await bearer(create(forms.on, true)).set('Dedup-Key', dedupKey);
    await knex('form').where('id', forms.on.formId).update({ enableSubmitterDraft: false });

    const second = await bearer(create(forms.on, true)).set('Dedup-Key', dedupKey);

    expect([first.status, second.status]).toEqual([201, 201]);
    expect(second.body.id).toBe(first.body.id);
    expect(await rowsOf(forms.on)).toHaveLength(1);
  });

  it.each([
    ['on', 201, 1],
    ['off', 403, 0],
  ])('answers an API key draft with drafts %s: %i', async (key, status, saved) => {
    const secret = uuid.v4();
    await knex('form_api_key').insert({ formId: forms[key].formId, secret, createdBy: TAG });

    const response = await create(forms[key], true).auth(forms[key].formId, secret);

    expect(response.status).toBe(status);
    expect(await rowsOf(forms[key])).toHaveLength(saved);
  });

  it('accepts a submission when the form has drafts off', async () => {
    const response = await bearer(create(forms.off, false));

    expect(response.status).toBe(201);
    expect(await rowsOf(forms.off)).toEqual([expect.objectContaining({ id: response.body.id, draft: false })]);
  });
});

describe('PUT /submissions/:formSubmissionId', () => {
  it('saves and submits an existing draft after the form turns drafts off', async () => {
    const { body } = await bearer(create(forms.on, true));
    await knex('form').where('id', forms.on.formId).update({ enableSubmitterDraft: false });
    const save = (draft) => bearer(appRequest.put(`/submissions/${body.id}`)).send({ draft, submission: { data: { a: 2 } } });

    const saved = await save(true);
    const submitted = await save(false);

    expect([saved.status, submitted.status]).toEqual([200, 200]);
    expect(await rowsOf(forms.on)).toEqual([expect.objectContaining({ id: body.id, draft: false, submission: { data: { a: 2 } } })]);
  });
});
