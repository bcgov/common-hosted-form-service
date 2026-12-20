const axios = require('axios');
const express = require('express');
const request = require('supertest');
const uuid = require('uuid');

const { connect, newTag, insertForm, insertSubmission, insertUser, removeRows } = require('../common/dbFixture');
const { encryptionService } = require('../../../src/components/encryptionService');
const jwtService = require('../../../src/components/jwtService');
const submissionTokenService = require('../../../src/components/submissionTokenService');
const { errorHandler } = require('../../../src/forms/common/middleware');
const { ExternalAPI } = require('../../../src/forms/common/models');
const proxyService = require('../../../src/forms/proxy/service');

//
// Proxy header and external API requests against a real database: login,
// form and submission access checks and the external API lookup run for
// real. JWT signature verification and the outgoing external API call are
// stubbed.
//

const PREFIX = 'it-proxyHeaders-';
const TAG = newTag(PREFIX);
const HEADER = 'X-CHEFS-PROXY-DATA';

let knex;
let appRequest;
let users;
let forms;
let submissionId;
let pubSubmissionId;
let unsharedSubmissionId;
let deletedSubmissionId;
let externalGet;
const tokens = {};

const headersFor = (body, token, extraHeaders = {}) => {
  const req = appRequest.post('/proxy/headers').set(extraHeaders).send(body);
  return token ? req.set('Authorization', `Bearer ${token}`) : req;
};

const proxyData = async (response) => proxyService.readProxyHeaders({ [HEADER]: response.body[HEADER] });

const callExternal = (proxyHeader, name = 'lookup') => appRequest.get('/proxy/external').set(HEADER, proxyHeader).set('X-CHEFS-EXTERNAL-API-NAME', name);

const insertApi = (formId, endpointUrl, columns) =>
  knex('external_api').insert({ id: uuid.v4(), formId, name: 'lookup', endpointUrl, code: 'APPROVED', createdBy: TAG, ...columns });

beforeAll(async () => {
  knex = connect();

  externalGet = jest.fn().mockResolvedValue({ data: { ok: true }, status: 200 });
  jest.spyOn(axios, 'create').mockImplementation(() => ({ get: externalGet }));
  jest.spyOn(jwtService, '_verify').mockImplementation(async (token) => {
    if (!tokens[token]) throw new Error('unexpected token');
    return tokens[token];
  });

  await removeRows(knex, PREFIX);

  users = {
    idir: await insertUser(knex, TAG, 'idir'),
    basic: await insertUser(knex, TAG, 'basic', 'bceid-basic'),
  };
  tokens.idir = users.idir.payload;
  tokens.basic = users.basic.payload;

  forms = {
    pub: await insertForm(knex, TAG, { idps: ['public'] }),
    idir: await insertForm(knex, TAG, { idps: ['idir'] }),
    unshared: await insertForm(knex, TAG, { idps: ['public'], enableSubmissionUrlSharing: false }),
    inactive: await insertForm(knex, TAG, { idps: ['public'], active: false }),
  };
  await insertApi(forms.pub.formId, 'https://pub.example.test/lookup');
  await insertApi(forms.pub.formId, 'https://pub.example.test/keyed', { name: 'keyed', sendApiKey: true, apiKeyHeader: 'X-API-KEY', apiKey: 'word' });
  await insertApi(forms.pub.formId, 'https://pub.example.test/reserved', { name: 'reserved', sendApiKey: true, apiKeyHeader: 'Connection', apiKey: 'word' });
  await insertApi(forms.idir.formId, 'https://idir.example.test/lookup');
  await insertApi(forms.inactive.formId, 'https://inactive.example.test/lookup');

  submissionId = await insertSubmission(knex, TAG, forms.idir.versionId);
  pubSubmissionId = await insertSubmission(knex, TAG, forms.pub.versionId);
  unsharedSubmissionId = await insertSubmission(knex, TAG, forms.unshared.versionId);
  deletedSubmissionId = await insertSubmission(knex, TAG, forms.pub.versionId, { deleted: true });
  await knex('form_submission_user').insert(
    ['submission_create', 'submission_read'].map((permission) => ({ id: uuid.v4(), formSubmissionId: submissionId, userId: users.idir.id, permission, createdBy: TAG }))
  );

  const app = express();
  app.use(express.json());
  app.use('/proxy', require('../../../src/forms/proxy/routes'));
  app.use(errorHandler);
  appRequest = request(app);
});

afterAll(async () => {
  try {
    if (knex) await removeRows(knex, TAG);
  } finally {
    jest.restoreAllMocks();
    if (knex) await knex.destroy();
  }
});

describe('POST /proxy/headers', () => {
  it('issues headers for a public form without a login', async () => {
    const response = await headersFor({ formId: forms.pub.formId, versionId: forms.pub.versionId });

    expect(response.status).toBe(200);
    expect(await proxyData(response)).toEqual(expect.objectContaining({ formId: forms.pub.formId, versionId: forms.pub.versionId, idp: 'public' }));
  });

  it('refuses a login form without a login', async () => {
    const response = await headersFor({ formId: forms.idir.formId });

    expect(response.status).toBe(401);
  });

  it('refuses a form the user has no access to', async () => {
    const response = await headersFor({ formId: forms.idir.formId }, 'basic');

    expect(response.status).toBe(401);
  });

  it('issues headers for a form the user has access to', async () => {
    const response = await headersFor({ formId: forms.idir.formId }, 'idir');

    expect(response.status).toBe(200);
    expect(await proxyData(response)).toEqual(expect.objectContaining({ formId: forms.idir.formId, username: users.idir.username }));
  });

  it('takes the form from a submission the user can read', async () => {
    const response = await headersFor({ formId: forms.pub.formId, submissionId }, 'idir');

    expect(response.status).toBe(200);
    expect(await proxyData(response)).toEqual(expect.objectContaining({ formId: forms.idir.formId, versionId: forms.idir.versionId, submissionId }));
  });

  it('takes the form from the submission over the form in the body', async () => {
    for (const token of ['basic', undefined]) {
      const response = await headersFor({ formId: forms.idir.formId, versionId: forms.idir.versionId, submissionId: pubSubmissionId }, token);

      expect(response.status).toBe(200);
      expect(await proxyData(response)).toEqual(expect.objectContaining({ formId: forms.pub.formId, versionId: forms.pub.versionId, submissionId: pubSubmissionId }));
    }
  });

  it('accepts a submission token for a submission that is not shared', async () => {
    const body = { submissionId: unsharedSubmissionId };

    expect((await headersFor(body)).status).toBe(401);

    const response = await headersFor(body, undefined, { 'X-Submission-Token': submissionTokenService.mint(unsharedSubmissionId) });
    expect(response.status).toBe(200);
    expect(await proxyData(response)).toEqual(expect.objectContaining({ formId: forms.unshared.formId, submissionId: unsharedSubmissionId }));
  });

  it('refuses a submission token issued for another submission', async () => {
    const response = await headersFor({ submissionId: unsharedSubmissionId }, undefined, { 'X-Submission-Token': submissionTokenService.mint(pubSubmissionId) });

    expect(response.status).toBe(401);
  });

  it('refuses a deleted submission without a login', async () => {
    expect((await headersFor({ submissionId: deletedSubmissionId })).status).toBe(401);
  });

  it('refuses a submission that does not exist', async () => {
    const response = await headersFor({ formId: forms.pub.formId, submissionId: uuid.v4() });

    expect(response.status).toBe(404);
    expect(response.body[HEADER]).toBeUndefined();
  });

  it('refuses a submission the user cannot read', async () => {
    expect((await headersFor({ formId: forms.pub.formId, submissionId }, 'basic')).status).toBe(401);
    expect((await headersFor({ formId: forms.pub.formId, submissionId })).status).toBe(401);
  });

  it('refuses an id that is not a uuid', async () => {
    expect((await headersFor({ formId: 'x' })).status).toBe(400);
    expect((await headersFor({ submissionId: ['x'] })).status).toBe(400);
  });
});

describe('GET /proxy/external', () => {
  it('calls the API of the form in the headers', async () => {
    const headers = await headersFor({ formId: forms.pub.formId });

    const response = await callExternal(headers.body[HEADER]);

    expect(response.status).toBe(200);
    expect(externalGet).toHaveBeenCalledWith('https://pub.example.test/lookup');
  });

  it('adds the path to the url of the API', async () => {
    const headers = await headersFor({ formId: forms.pub.formId });

    const response = await callExternal(headers.body[HEADER]).set('X-CHEFS-EXTERNAL-API-PATH', '/items?page=1');

    expect(response.status).toBe(200);
    expect(externalGet).toHaveBeenCalledWith('https://pub.example.test/lookup/items?page=1');
  });

  it('sends the API key in the configured header', async () => {
    const headers = await headersFor({ formId: forms.pub.formId });

    const response = await callExternal(headers.body[HEADER], 'keyed');

    expect(response.status).toBe(200);
    expect(axios.create).toHaveBeenLastCalledWith(expect.objectContaining({ headers: { 'X-API-KEY': 'word' } }));
  });

  it('rejects an API with a reserved header name', async () => {
    const headers = await headersFor({ formId: forms.pub.formId });

    const response = await callExternal(headers.body[HEADER], 'reserved');

    expect(response.status).toBe(400);
    expect(externalGet).not.toHaveBeenCalled();
  });

  it.each(['../items', '..%2fitems'])('rejects the path %p', async (path) => {
    const headers = await headersFor({ formId: forms.pub.formId });

    const response = await callExternal(headers.body[HEADER]).set('X-CHEFS-EXTERNAL-API-PATH', path);

    expect(response.status).toBe(400);
    expect(externalGet).not.toHaveBeenCalled();
  });

  it('rejects headers for a form that is not active', async () => {
    const header = encryptionService.encryptProxy({ formId: forms.inactive.formId, idp: 'public', issuedAt: Date.now() });

    const response = await callExternal(header);

    expect(response.status).toBe(400);
    expect(externalGet).not.toHaveBeenCalled();
  });

  it('rejects headers with no issue time or older than a day', async () => {
    const data = { formId: forms.pub.formId, idp: 'public' };
    for (const header of [data, { ...data, issuedAt: Date.now() - 25 * 60 * 60 * 1000 }]) {
      const response = await callExternal(encryptionService.encryptProxy(header));

      expect(response.status).toBe(400);
    }
    expect(externalGet).not.toHaveBeenCalled();
  });
});

describe('external API lookup', () => {
  it('finds an external API by form and name', async () => {
    expect(await ExternalAPI.query().modify('findByFormIdAndName', undefined, 'lookup').first()).toBeUndefined();

    const found = await ExternalAPI.query().modify('findByFormIdAndName', forms.idir.formId, 'lookup').first();
    expect(found.endpointUrl).toBe('https://idir.example.test/lookup');
  });
});
