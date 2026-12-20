const express = require('express');
const request = require('supertest');
const uuid = require('uuid');

const { connect, newTag, insertForm, insertUser, removeRows } = require('../common/dbFixture');
const jwtService = require('../../../src/components/jwtService');
const { errorHandler } = require('../../../src/forms/common/middleware');

//
// User search, team listing and team membership requests against a real
// database: login, form access checks and the queries run for real. JWT
// signature verification is stubbed.
//

const PREFIX = 'it-userSearch-';
const TAG = newTag(PREFIX);
const FIELDS = ['email', 'fullName', 'id', 'idpCode', 'username'];

let knex;
let appRequest;
let users;
let forms;
const tokens = {};

const get = (path, query, token) => appRequest.get(path).query(query).set('Authorization', `Bearer ${token}`);
const ids = (response) => response.body.map((u) => u.id ?? u.userId).sort((a, b) => a.localeCompare(b));
const idsOf = (...keys) => keys.map((key) => users[key].id).sort((a, b) => a.localeCompare(b));

beforeAll(async () => {
  knex = connect();

  jest.spyOn(jwtService, '_verify').mockImplementation(async (token) => {
    if (!tokens[token]) throw new Error('unexpected token');
    return tokens[token];
  });

  await removeRows(knex, PREFIX);

  users = {
    idir: await insertUser(knex, TAG, 'idir'),
    basic: await insertUser(knex, TAG, 'basic', 'bceid-basic'),
    owner: await insertUser(knex, TAG, 'owner'),
    designer: await insertUser(knex, TAG, 'designer'),
    outsider: await insertUser(knex, TAG, 'outsider'),
  };
  tokens.idir = users.idir.payload;
  tokens.basic = users.basic.payload;

  forms = {
    idir: await insertForm(knex, TAG, { idps: ['idir'] }),
    pub: await insertForm(knex, TAG, { idps: ['public'] }),
  };
  const roles = [
    [forms.idir, users.idir, 'owner'],
    [forms.idir, users.owner, 'owner'],
    [forms.idir, users.designer, 'form_designer'],
    [forms.pub, users.owner, 'owner'],
  ];
  await knex('form_role_user').insert(roles.map(([form, user, role]) => ({ id: uuid.v4(), formId: form.formId, userId: user.id, role, createdBy: TAG })));

  const app = express();
  app.use(express.json());
  app.use('/users', require('../../../src/forms/user/routes'));
  app.use('/rbac', require('../../../src/forms/rbac/routes'));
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

describe('GET /users', () => {
  it.each([
    ['no idpCode', { email: 'a@example.com' }],
    ['an unknown idpCode', { idpCode: 'nope', email: 'a@example.com' }],
    ['a repeated idpCode', { idpCode: ['idir', 'idir'], email: 'a@example.com' }],
    ['no search term', { idpCode: 'idir', stale: 'false' }],
    ['a short search term', { idpCode: 'idir', email: 'ab' }],
    ['a repeated search term', { idpCode: 'idir', email: ['a@example.com', 'b@example.com'] }],
    ['part of a value', { idpCode: 'idir', search: TAG }],
    ['a name', { idpCode: 'idir', fullName: 'owner' }],
    ['an idpUserId', { idpCode: 'idir', idpUserId: 'abc-123' }],
    ['a stale value that is not a boolean', { idpCode: 'idir', email: 'a@example.com', stale: 'maybe' }],
  ])('refuses %s from a BCeID user', async (_name, query) => {
    const response = await get('/users', query, 'basic');

    expect(response.status).toBe(422);
  });

  it('finds a user by the whole email in any case', async () => {
    const response = await get('/users', { idpCode: 'idir', email: users.owner.email.toUpperCase() }, 'basic');

    expect(response.status).toBe(200);
    expect(ids(response)).toEqual(idsOf('owner'));
    expect(Object.keys(response.body[0]).sort((a, b) => a.localeCompare(b))).toEqual(FIELDS);
  });

  it('finds a user by the whole username', async () => {
    const response = await get('/users', { idpCode: 'idir', username: users.owner.username }, 'basic');

    expect(response.status).toBe(200);
    expect(ids(response)).toEqual(idsOf('owner'));
  });

  it('finds a BCeID user by the whole email in any case', async () => {
    const response = await get('/users', { idpCode: 'bceid-basic', email: users.basic.email.toUpperCase() }, 'basic');

    expect(response.status).toBe(200);
    expect(ids(response)).toEqual(idsOf('basic'));
    expect(Object.keys(response.body[0]).sort((a, b) => a.localeCompare(b))).toEqual(FIELDS);
  });

  it('compares the whole email of a BCeID user', async () => {
    const response = await get('/users', { idpCode: 'bceid-basic', email: users.basic.email.slice(0, -4) }, 'idir');

    expect(response.status).toBe(200);
    expect(response.body).toEqual([]);
  });

  it('needs an email or username to find a BCeID user', async () => {
    const response = await get('/users', { idpCode: 'bceid-basic', search: TAG }, 'idir');

    expect(response.status).toBe(422);
    expect(response.body.detail).toBe('Could not retrieve BCeID users. Invalid options provided.');
  });

  it('refuses an email that is not valid text', async () => {
    const response = await get('/users', { idpCode: 'idir', email: 'a\0b@example.com' }, 'basic');

    expect(response.status).toBe(422);
    expect(response.body.detail).toBe('Sorry... the database does not like the data you provided :(');
  });

  it('compares the whole email', async () => {
    const response = await get('/users', { idpCode: 'idir', email: users.owner.email.slice(0, -4) }, 'basic');

    expect(response.status).toBe(200);
    expect(response.body).toEqual([]);
  });

  it('finds users by part of a value for an IDIR user', async () => {
    const response = await get('/users', { idpCode: 'idir', search: `${TAG}-o` }, 'idir');

    expect(response.status).toBe(200);
    expect(ids(response)).toEqual(idsOf('owner', 'outsider'));
    expect(Object.keys(response.body[0]).sort((a, b) => a.localeCompare(b))).toEqual(FIELDS);
  });

  it('matches the given characters', async () => {
    const response = await get('/users', { idpCode: 'idir', search: `${TAG}_owner` }, 'idir');

    expect(response.status).toBe(200);
    expect(response.body).toEqual([]);
  });

  it('refuses a short search from an IDIR user', async () => {
    const response = await get('/users', { idpCode: 'idir', search: 'ab' }, 'idir');

    expect(response.status).toBe(422);
  });

  it('returns at most 50 users', async () => {
    const tag = `${TAG}m`;
    await Promise.all(Array.from({ length: 51 }, (_, i) => insertUser(knex, tag, `u${i}`)));

    const response = await get('/users', { idpCode: 'idir', search: `${tag}-u` }, 'idir');

    expect(response.status).toBe(200);
    expect(response.body).toHaveLength(50);
  });
});

describe('GET /rbac/forms', () => {
  it('lists the users with a role when no filter is given', async () => {
    const response = await get('/rbac/forms', { formId: forms.idir.formId }, 'idir');

    expect(response.status).toBe(200);
    expect(ids(response)).toEqual(idsOf('idir', 'owner', 'designer'));
  });

  it('ignores an idps filter', async () => {
    const response = await get('/rbac/forms', { formId: forms.idir.formId, idps: '*' }, 'idir');

    expect(response.status).toBe(200);
    expect(ids(response)).toEqual(idsOf('idir', 'owner', 'designer'));
  });

  it.each([
    ['a permission every user has', { permissions: 'form_read' }, ['idir', 'owner', 'designer']],
    ['any permission', { permissions: '*' }, ['idir', 'owner', 'designer']],
    ['a role or permission', { roles: 'owner', permissions: 'form_read' }, ['idir', 'owner', 'designer']],
    ['a permission of one role', { permissions: 'team_update' }, ['idir', 'owner']],
  ])('lists only users with a role for %s', async (_name, query, expected) => {
    const response = await get('/rbac/forms', { formId: forms.idir.formId, ...query }, 'idir');

    expect(response.status).toBe(200);
    expect(ids(response)).toEqual(idsOf(...expected));
  });

  it('keeps a roles filter', async () => {
    const response = await get('/rbac/forms', { formId: forms.idir.formId, roles: 'form_designer' }, 'idir');

    expect(response.status).toBe(200);
    expect(ids(response)).toEqual(idsOf('designer'));
  });
});

describe('GET /rbac/form/user', () => {
  const isMember = (query) => get('/rbac/form/user', { formId: forms.pub.formId, ...query }, 'basic');

  it('is true for the whole email of a user with a role, in any case', async () => {
    const response = await isMember({ email: users.owner.email.toUpperCase() });

    expect(response.status).toBe(200);
    expect(response.body).toBe(true);
  });

  it('is true for the id of a user with a role', async () => {
    const response = await isMember({ userId: users.owner.id });

    expect(response.status).toBe(200);
    expect(response.body).toBe(true);
  });

  it.each([
    ['the id of a user without a role', () => ({ userId: users.outsider.id })],
    ['part of an email', () => ({ email: users.owner.email.slice(0, -4) })],
    ['a user without a role', () => ({ email: users.outsider.email })],
    ['a user without a role and other filters', () => ({ email: users.outsider.email, idps: '*', roles: '*' })],
    ['no user', () => ({})],
  ])('is false for %s', async (_name, query) => {
    const response = await isMember(query());

    expect(response.status).toBe(200);
    expect(response.body).toBe(false);
  });
});
