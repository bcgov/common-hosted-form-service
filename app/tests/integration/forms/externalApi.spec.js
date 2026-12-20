const express = require('express');
const request = require('supertest');
const uuid = require('uuid');

const { connect, newTag, insertForm, insertUser, removeRows } = require('../common/dbFixture');
const jwtService = require('../../../src/components/jwtService');
const adminService = require('../../../src/forms/admin/service');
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
let admin;
let forms;
let baseUrl;

const bearer = (req) => req.set('Authorization', 'Bearer owner');
const create = (form, body) => bearer(appRequest.post(`/forms/${form.formId}/externalAPIs`)).send(body);
const approve = (id, body) =>
  appRequest
    .put(`/admin/externalAPIs/${id}`)
    .set('Authorization', 'Bearer admin')
    .send({ code: 'APPROVED', allowSendUserToken: false, ...body });
const update = (form, id, body) => bearer(appRequest.put(`/forms/${form.formId}/externalAPIs/${id}`)).send(body);

const apisOf = (form) => knex('external_api').where('formId', form.formId);
const readApi = (id) => knex('external_api').where({ id }).first();
const codeOf = async (api) => (await readApi(api.id)).code;
const insertApi = async (form, columns) => {
  const id = uuid.v4();
  await knex('external_api').insert({ id, formId: form.formId, name: 'lookup', endpointUrl: `${baseUrl}/items`, code: 'SUBMITTED', createdBy: TAG, ...columns });
  return readApi(id);
};

// Sends a request while a transaction holds a change to the record, then commits
// the change.
const sendDuring = async (api, change, send) => {
  const trx = await knex.transaction();
  let response;
  try {
    await trx('external_api').where('id', api.id).update(change);
    const pending = send().then((result) => (response = result));
    const waiting = async () =>
      (await knex('pg_stat_activity').where({ datname: knex.client.database(), wait_event_type: 'Lock' }).whereILike('query', '%external_api%')).length > 0;
    const deadline = Date.now() + 10000;
    while (!response && Date.now() < deadline && !(await waiting())) await new Promise((resolve) => setTimeout(resolve, 20));
    expect(response).toBeUndefined();
    await trx.commit();
    await pending;
  } finally {
    if (!trx.isCompleted()) await trx.rollback();
  }
  return response;
};

beforeAll(async () => {
  knex = connect();

  await removeRows(knex, PREFIX);

  owner = await insertUser(knex, TAG, 'owner');
  admin = await insertUser(knex, TAG, 'admin');
  jest.spyOn(jwtService, '_verify').mockImplementation(async (token) => {
    if (token === 'admin') return { ...admin.payload, client_roles: ['admin'] };
    if (token === 'owner') return owner.payload;
    throw new Error('unexpected token');
  });

  const app = express();
  app.use(express.json());
  app.use('/admin', require('../../../src/forms/admin/routes'));
  app.use('/forms', require('../../../src/forms/form/externalApi/routes'));
  app.use(errorHandler);
  appRequest = request(app);
});

beforeEach(async () => {
  // Saving a record looks for approved records with its url, or one above it.
  baseUrl = `https://${uuid.v4()}.example.com`;
  const idps = ['idir'];
  forms = {
    own: await insertForm(knex, TAG, { idps, ministry: 'CITZ' }),
    peer: await insertForm(knex, TAG, { idps, ministry: 'CITZ' }),
    other: await insertForm(knex, TAG, { idps, ministry: 'HLTH' }),
  };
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
      code: 'PENDING',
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

  it.each(['apiKeyHeader', 'userTokenHeader'])('refuses a reserved %s', async (field) => {
    const body = { ...settings, endpointUrl: `${baseUrl}/items`, sendUserToken: true, userTokenHeader: 'Authorization', [field]: 'Connection' };

    const response = await create(forms.own, body);

    expect(response.status).toBe(422);
    expect(await apisOf(forms.own)).toEqual([]);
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

  it('refuses a reserved header name and changes nothing', async () => {
    const api = await insertApi(forms.own, { code: 'APPROVED' });

    const response = await update(forms.own, api.id, { ...api, sendApiKey: true, apiKeyHeader: 'Connection', apiKey: 'word' });

    expect(response.status).toBe(422);
    expect(await readApi(api.id)).toEqual(api);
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

    const response = await sendDuring(api, { code: 'DENIED' }, () => update(forms.own, api.id, { ...api, name: 'renamed' }));

    expect(response.status).toBe(200);
    expect(await readApi(api.id)).toMatchObject({ name: 'renamed', code: 'DENIED' });
  });
});

describe('approval of a known url', () => {
  const save = async (form, path) => {
    const response = await create(form, { name: 'new', endpointUrl: `${baseUrl}${path}` });
    expect(response.status).toBe(201);
    return response.body.code;
  };

  it.each([
    ['/api', 'APPROVED'],
    ['/api/', 'APPROVED'],
    ['/api/items?page=1', 'APPROVED'],
    ['/', 'SUBMITTED'],
    ['/apis', 'SUBMITTED'],
    ['/api/../items', 'SUBMITTED'],
  ])('creates %s as %s when the ministry has /api approved', async (path, code) => {
    await insertApi(forms.peer, { code: 'APPROVED', endpointUrl: `${baseUrl}/api?page=1` });

    expect(await save(forms.own, path)).toBe(code);
  });

  it('does not use the records of another ministry', async () => {
    await insertApi(forms.other, { code: 'APPROVED' });

    expect(await save(forms.own, '/items')).toBe('SUBMITTED');
  });

  it('uses the records of the form when it has no ministry', async () => {
    await knex('form').whereIn('id', [forms.own.formId, forms.peer.formId]).update({ ministry: '' });
    await insertApi(forms.peer, { code: 'APPROVED' });
    expect(await save(forms.own, '/items')).toBe('SUBMITTED');

    await insertApi(forms.own, { code: 'APPROVED', name: 'approved' });
    expect(await save(forms.own, '/items')).toBe('APPROVED');
  });

  it('changes only the saved record', async () => {
    const waiting = await insertApi(forms.own);
    await insertApi(forms.peer, { code: 'APPROVED' });

    expect(await save(forms.own, '/items')).toBe('APPROVED');
    expect(await codeOf(waiting)).toBe('SUBMITTED');
  });

  it('approves a record that changes to a known url', async () => {
    const api = await insertApi(forms.own, { code: 'DENIED' });
    await insertApi(forms.peer, { code: 'APPROVED' });

    await update(forms.own, api.id, { ...api, name: 'renamed' });
    expect(await codeOf(api)).toBe('DENIED');

    await update(forms.own, api.id, { ...api, endpointUrl: `${baseUrl}/items/1` });
    expect(await codeOf(api)).toBe('APPROVED');
  });

  it('leaves a record that can send user tokens', async () => {
    const token = { allowSendUserToken: true, sendUserToken: true, userTokenHeader: 'Authorization' };
    const api = await insertApi(forms.own, { endpointUrl: `${baseUrl}/people`, code: 'APPROVED', ...token });
    await insertApi(forms.peer, { code: 'APPROVED' });

    const response = await update(forms.own, api.id, { ...api, endpointUrl: `${baseUrl}/items`, allowSendUserToken: false });

    expect(response.status).toBe(200);
    expect(await readApi(api.id)).toMatchObject({ code: 'SUBMITTED', ...token });
  });
});

describe('PUT /admin/externalAPIs/:externalApiId', () => {
  it('approves the submitted records of the ministry within the url', async () => {
    const api = await insertApi(forms.own, { endpointUrl: `${baseUrl}/api?page=1` });
    const at = (form, path, columns) => insertApi(form, { endpointUrl: `${baseUrl}${path}`, ...columns });
    const approved = [await at(forms.own, '/api'), await at(forms.peer, '/api/items')];
    const left = [
      await at(forms.peer, '/'),
      await at(forms.peer, '/apis'),
      await at(forms.peer, '/api', { allowSendUserToken: true }),
      await at(forms.peer, '/api', { code: 'DENIED' }),
      await at(forms.other, '/api'),
    ];

    const response = await approve(api.id, { endpointUrl: api.endpointUrl });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ id: api.id, code: 'APPROVED', updatedBy: 'ADMIN' });
    for (const record of approved) expect(await codeOf(record)).toBe('APPROVED');
    for (const record of left) expect(await readApi(record.id)).toEqual(record);
  });

  it('leaves a record that is being saved', async () => {
    const api = await insertApi(forms.own);
    const busy = await insertApi(forms.peer);
    const trx = await knex.transaction();
    let response;
    try {
      await trx('external_api').where('id', busy.id).forUpdate();
      response = await approve(api.id, { endpointUrl: api.endpointUrl }).timeout(10000);
    } finally {
      await trx.rollback();
    }

    expect(response.status).toBe(200);
    expect(await codeOf(api)).toBe('APPROVED');
    expect(await codeOf(busy)).toBe('SUBMITTED');
  });

  it('approves the records of each url when two approvals overlap', async () => {
    const otherUrl = `${baseUrl}/other`;
    const [first, second] = [await insertApi(forms.own), await insertApi(forms.own, { name: 'second', endpointUrl: otherUrl })];
    const [firstMatch, secondMatch] = [await insertApi(forms.peer), await insertApi(forms.peer, { name: 'second', endpointUrl: otherUrl })];

    // The first approval is held open after it has approved its matches.
    let release;
    const held = new Promise((resolve) => (release = resolve));
    let reached;
    const approving = new Promise((resolve) => (reached = resolve));
    const approveMany = adminService._approveMany;
    jest.spyOn(adminService, '_approveMany').mockImplementationOnce(async (...args) => {
      await approveMany(...args);
      reached();
      await held;
    });
    const firstResponse = approve(first.id, { endpointUrl: first.endpointUrl }).then((response) => response);
    let secondResponse;
    try {
      await approving;
      secondResponse = await approve(second.id, { endpointUrl: otherUrl }).timeout(10000);
    } finally {
      release();
    }

    expect(secondResponse.status).toBe(200);
    expect((await firstResponse).status).toBe(200);
    for (const api of [first, firstMatch, second, secondMatch]) expect(await codeOf(api)).toBe('APPROVED');
  });

  it('answers 404 for a record that does not exist', async () => {
    expect((await approve(uuid.v4(), { endpointUrl: baseUrl })).status).toBe(404);
  });

  it('refuses an approval for another url', async () => {
    const api = await insertApi(forms.own);
    const waiting = await insertApi(forms.peer);

    const response = await approve(api.id, { endpointUrl: baseUrl });

    expect(response.status).toBe(409);
    expect(await readApi(api.id)).toEqual(api);
    expect(await readApi(waiting.id)).toEqual(waiting);
  });

  it('refuses an approval when the url changes while the request waits', async () => {
    const api = await insertApi(forms.own);

    const response = await sendDuring(api, { endpointUrl: `${baseUrl}/people` }, () => approve(api.id, { endpointUrl: api.endpointUrl }));

    expect(response.status).toBe(409);
    expect(await codeOf(api)).toBe('SUBMITTED');
  });

  it('sets another status on the named record', async () => {
    const api = await insertApi(forms.own, { code: 'APPROVED' });
    const peer = await insertApi(forms.peer);

    const response = await approve(api.id, { code: 'DENIED' });

    expect(response.status).toBe(200);
    expect(await codeOf(api)).toBe('DENIED');
    expect(await codeOf(peer)).toBe('SUBMITTED');
  });
});
