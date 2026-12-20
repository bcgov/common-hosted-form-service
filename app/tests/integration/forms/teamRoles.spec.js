const express = require('express');
const request = require('supertest');
const uuid = require('uuid');

const { connect, newTag, insertForm, insertUser, removeRows } = require('../common/dbFixture');
const jwtService = require('../../../src/components/jwtService');
const { errorHandler } = require('../../../src/forms/common/middleware');

//
// Form role requests against a real database: login, form access checks and the
// queries run for real. JWT signature verification is stubbed.
//

const PREFIX = 'it-teamRoles-';
const TAG = newTag(PREFIX);

let knex;
let appRequest;
let users;
let form;
const tokens = {};

const addRoles = (user, roles) => knex('form_role_user').insert(roles.map((role) => ({ id: uuid.v4(), formId: form.formId, userId: user.id, role, createdBy: TAG })));
const rolesOf = async (user) => (await knex('form_role_user').where({ formId: form.formId, userId: user.id }).orderBy('role')).map((row) => row.role);

const putRoles = (path, token, user, roles) =>
  appRequest
    .put(path)
    .query({ formId: form.formId, userId: user.id })
    .set('Authorization', `Bearer ${token}`)
    .send(roles.map((role) => ({ formId: form.formId, userId: user.id, role })));

beforeAll(async () => {
  knex = connect();

  jest.spyOn(jwtService, '_verify').mockImplementation(async (token) => {
    if (!tokens[token]) throw new Error('unexpected token');
    return tokens[token];
  });

  await removeRows(knex, PREFIX);

  users = {};
  for (const key of ['owner', 'manager', 'designer', 'member', 'admin']) {
    users[key] = await insertUser(knex, TAG, key);
    tokens[key] = users[key].payload;
  }
  tokens.admin.client_roles = ['admin'];

  const app = express();
  app.use(express.json());
  app.use('/admin', require('../../../src/forms/admin/routes'));
  app.use('/rbac', require('../../../src/forms/rbac/routes'));
  app.use(errorHandler);
  appRequest = request(app);
});

beforeEach(async () => {
  form = await insertForm(knex, TAG, { idps: ['idir'] });
  await addRoles(users.owner, ['owner']);
  await addRoles(users.manager, ['team_manager']);
  await addRoles(users.designer, ['form_designer']);
});

afterAll(async () => {
  try {
    if (knex) await removeRows(knex, TAG);
  } finally {
    jest.restoreAllMocks();
    if (knex) await knex.destroy();
  }
});

describe.each(['/rbac/forms', '/rbac/users'])('PUT %s', (path) => {
  it.each([
    ['owner', ['form_designer', 'owner']],
    ['manager', ['submission_reviewer', 'team_manager']],
  ])('lets the %s set the roles %j', async (token, roles) => {
    const response = await putRoles(path, token, users.member, roles);

    expect(response.status).toBe(200);
    expect(response.body.map((row) => row.userId)).toEqual([users.member.id]);
    expect(await rolesOf(users.member)).toEqual(roles);
  });

  it.each([
    ['manager', 'member', ['owner']],
    ['manager', 'member', ['form_designer']],
    ['manager', 'manager', ['owner', 'team_manager']],
    ['manager', 'owner', ['submission_reviewer']],
    ['designer', 'member', ['submission_reviewer']],
    ['member', 'member', ['submission_reviewer']],
  ])('keeps the role rules for the %s changing the %s to %j', async (token, key, roles) => {
    const before = await rolesOf(users[key]);

    const response = await putRoles(path, token, users[key], roles);

    expect(response.status).toBe(401);
    expect(await rolesOf(users[key])).toEqual(before);
  });

  it('keeps the only owner', async () => {
    const response = await putRoles(path, 'owner', users.owner, ['submission_reviewer']);

    expect(response.status).toBe(400);
    expect(await rolesOf(users.owner)).toEqual(['owner']);
  });

  it('lets one of two owners change their roles', async () => {
    await addRoles(users.member, ['owner']);

    const response = await putRoles(path, 'owner', users.owner, ['submission_reviewer']);

    expect(response.status).toBe(200);
    expect(await rolesOf(users.owner)).toEqual(['submission_reviewer']);
  });

  it('needs a user id', async () => {
    const response = await putRoles(path, 'owner', { id: undefined }, []);

    expect(response.status).toBe(400);
    expect(await rolesOf(users.owner)).toEqual(['owner']);
  });
});

describe('PUT /admin/forms/:formId/addUser', () => {
  it('lets an administrator change the only owner', async () => {
    const response = await putRoles(`/admin/forms/${form.formId}/addUser`, 'admin', users.owner, ['submission_reviewer']);

    expect(response.status).toBe(200);
    expect(await rolesOf(users.owner)).toEqual(['submission_reviewer']);
  });
});
