const express = require('express');
const request = require('supertest');
const uuid = require('uuid');

const { connect, newTag, insertForm, insertUser, removeRows } = require('../common/dbFixture');
const jwtService = require('../../../src/components/jwtService');
const { errorHandler } = require('../../../src/forms/common/middleware');

//
// External API requests against a real database: login, form access checks and
// the queries run for real. JWT signature verification is stubbed.
//

const PREFIX = 'it-externalApi-';
const TAG = newTag(PREFIX);

let knex;
let appRequest;
let owner;
let forms;
let baseUrl;

const bearer = (req) => req.set('Authorization', 'Bearer owner');
const create = (form, body) => bearer(appRequest.post(`/forms/${form.formId}/externalAPIs`)).send(body);
const update = (form, id, body) => bearer(appRequest.put(`/forms/${form.formId}/externalAPIs/${id}`)).send(body);

const apisOf = (form) => knex('external_api').where('formId', form.formId);
const readApi = (id) => knex('external_api').where({ id }).first();
const insertApi = async (form, columns) => {
  const id = uuid.v4();
  await knex('external_api').insert({ id, formId: form.formId, name: 'lookup', endpointUrl: `${baseUrl}/items`, code: 'SUBMITTED', createdBy: TAG, ...columns });
  return readApi(id);
};

beforeAll(async () => {
  knex = connect();

  await removeRows(knex, PREFIX);

  owner = await insertUser(knex, TAG, 'owner');
  jest.spyOn(jwtService, '_verify').mockImplementation(async (token) => {
    if (token !== 'owner') throw new Error('unexpected token');
    return owner.payload;
  });

  const app = express();
  app.use(express.json());
  app.use('/forms', require('../../../src/forms/form/externalApi/routes'));
  app.use(errorHandler);
  appRequest = request(app);
});

beforeEach(async () => {
  // Saving a record looks for approved records with the same url.
  baseUrl = `https://${uuid.v4()}.example.com`;
  const idps = ['idir'];
  forms = { own: await insertForm(knex, TAG, { idps }), other: await insertForm(knex, TAG, { idps }) };
  await knex('form_role_user').insert({ id: uuid.v4(), formId: forms.own.formId, userId: owner.id, role: 'owner', createdBy: TAG });
});

afterAll(async () => {
  try {
    if (knex) await removeRows(knex, TAG);
  } finally {
    jest.restoreAllMocks();
    if (knex) await knex.destroy();
  }
});

describe('POST /forms/:formId/externalAPIs', () => {
  const settings = { name: 'lookup', sendApiKey: true, apiKeyHeader: 'X-API-KEY', apiKey: 'word', sendUserInfo: true };

  it('saves the settings with a server id, form, status and user', async () => {
    const id = uuid.v4();
    const endpointUrl = `${baseUrl}/items?page=1`;

    const response = await create(forms.own, {
      ...settings,
      endpointUrl,
      id,
      formId: forms.other.formId,
      code: 'APPROVED',
      allowSendUserToken: true,
      createdBy: 'someone',
      createdAt: '2020-01-01T00:00:00.000Z',
      updatedBy: 'someone',
      note: 'extra',
    });

    expect(response.status).toBe(201);
    expect(response.body.id).not.toBe(id);
    const [saved, ...rest] = await apisOf(forms.own);
    expect(rest).toEqual([]);
    expect(saved).toMatchObject({
      ...settings,
      endpointUrl,
      id: response.body.id,
      formId: forms.own.formId,
      code: 'SUBMITTED',
      allowSendUserToken: false,
      createdBy: owner.usernameIdp,
      updatedBy: null,
    });
    expect(new Date(saved.createdAt).getFullYear()).toBeGreaterThan(2020);
    expect(await apisOf(forms.other)).toEqual([]);
  });

  it.each([undefined, 42, 'ftp://api.example.com', 'https://', 'https://%', 'https://user:word@api.example.com/items'])('refuses the endpointUrl %p', async (endpointUrl) => {
    const response = await create(forms.own, { ...settings, endpointUrl });

    expect(response.status).toBe(422);
    expect(await apisOf(forms.own)).toEqual([]);
  });
});

describe('PUT /forms/:formId/externalAPIs/:externalAPIId', () => {
  it('updates and returns the record in the path', async () => {
    const named = await insertApi(forms.own, { code: 'APPROVED' });
    const other = await insertApi(forms.other, { name: 'other' });

    const response = await update(forms.own, named.id, { ...other, name: 'renamed', endpointUrl: named.endpointUrl, updatedBy: 'someone' });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ id: named.id, formId: forms.own.formId, name: 'renamed' });
    expect(await readApi(named.id)).toMatchObject({ formId: forms.own.formId, name: 'renamed', code: 'APPROVED', createdBy: TAG, updatedBy: owner.usernameIdp });
    expect(await readApi(other.id)).toEqual(other);
  });

  it.each([
    ['query', '/items?page=2', 'APPROVED'],
    ['path', '/people', 'SUBMITTED'],
  ])('sets the status after a change of %s', async (_part, path, code) => {
    const api = await insertApi(forms.own, { code: 'APPROVED' });
    const endpointUrl = `${baseUrl}${path}`;

    const response = await update(forms.own, api.id, { ...api, endpointUrl });

    expect(response.status).toBe(200);
    expect(await readApi(api.id)).toMatchObject({ endpointUrl, code });
  });

  it('refuses an invalid endpointUrl', async () => {
    const api = await insertApi(forms.own, { code: 'APPROVED' });

    const response = await update(forms.own, api.id, { ...api, endpointUrl: 'https://user:word@api.example.com/items' });

    expect(response.status).toBe(422);
    expect(await readApi(api.id)).toEqual(api);
  });

  it('answers 404 for a record of another form', async () => {
    const other = await insertApi(forms.other);

    const response = await update(forms.own, other.id, { ...other, name: 'renamed' });

    expect(response.status).toBe(404);
    expect(await readApi(other.id)).toEqual(other);
  });

  it('keeps a status that changes while the request waits', async () => {
    const api = await insertApi(forms.own, { code: 'APPROVED' });
    const review = await knex.transaction();
    let response;
    try {
      await review('external_api').where('id', api.id).update({ code: 'DENIED' });
      const pending = update(forms.own, api.id, { ...api, name: 'renamed' }).then((result) => (response = result));
      const waiting = async () =>
        (await knex('pg_stat_activity').where({ datname: knex.client.database(), wait_event_type: 'Lock' }).whereILike('query', '%external_api%')).length > 0;
      const deadline = Date.now() + 10000;
      while (!response && Date.now() < deadline && !(await waiting())) await new Promise((resolve) => setTimeout(resolve, 20));
      expect(response).toBeUndefined();
      await review.commit();
      await pending;
    } finally {
      if (!review.isCompleted()) await review.rollback();
    }

    expect(response.status).toBe(200);
    expect(await readApi(api.id)).toMatchObject({ name: 'renamed', code: 'DENIED' });
  });
});
