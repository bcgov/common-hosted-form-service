const axios = require('axios');
const MockAdapter = require('axios-mock-adapter');
const express = require('express');
const request = require('supertest');
const uuid = require('uuid');

const { connect, newTag, insertForm, insertSubmission, insertUser, removeRows } = require('../common/dbFixture');
const jwtService = require('../../../src/components/jwtService');
const emailService = require('../../../src/forms/email/emailService');
const { errorHandler } = require('../../../src/forms/common/middleware');
const submissionService = require('../../../src/forms/submission/service');

//
// Draft sharing requests against a real database: login, submission access
// checks and the queries run for real. JWT signature verification, the CSTAR
// responses and the two notification emails are stubbed.
//

const PREFIX = 'it-submissionSharing-';
const TAG = newTag(PREFIX);
const SUBMITTER_PERMISSIONS = ['submission_create', 'submission_delete', 'submission_read', 'submission_update'];
const SHARED = ['submission_read', 'submission_update'];
const BAD_DATA = 'Sorry... the database does not like the data you provided :(';

let knex;
let appRequest;
let cstar;
let users;
let forms;
const tokens = {};

const auth = (req, token) => req.set('Authorization', `Bearer ${token}`);
const put = (query, body, token = 'submitter') => auth(appRequest.put('/rbac/submissions').query(query), token).send(body);
const share = (formSubmissionId, user, permissions, token) => put({ formSubmissionId, userId: user.id }, { permissions }, token);

const addPermissions = (formSubmissionId, user, permissions) =>
  knex('form_submission_user').insert(permissions.map((permission) => ({ id: uuid.v4(), formSubmissionId, userId: user.id, permission, createdBy: TAG })));

const permissionsOf = async (formSubmissionId, user) =>
  (await knex('form_submission_user').where({ formSubmissionId, userId: user.id }).orderBy('permission')).map((row) => row.permission);

// A draft by the submitter, shared with the given users.
const newDraft = async (form, { sharedWith = [], ...columns } = {}) => {
  const id = await insertSubmission(knex, TAG, form.versionId, { draft: true, ...columns });
  await addPermissions(id, users.submitter, SUBMITTER_PERMISSIONS);
  for (const user of sharedWith) await addPermissions(id, user, SHARED);
  return id;
};

const expectProfiles = (response) => {
  for (const { userId, user } of response.body) {
    const { id, username, email, idpCode } = Object.values(users).find((each) => each.id === userId);
    expect(user).toEqual({ id, username, email, idpCode, fullName: expect.any(String) });
  }
};

const expectNoEmail = () => {
  expect(emailService.submissionAssigned).not.toBeCalled();
  expect(emailService.submissionUnassigned).not.toBeCalled();
};

beforeAll(async () => {
  knex = connect();
  cstar = new MockAdapter(axios);

  jest.spyOn(jwtService, '_verify').mockImplementation(async (token) => {
    if (!tokens[token]) throw new Error('unexpected token');
    return tokens[token];
  });

  await removeRows(knex, PREFIX);

  users = {
    submitter: await insertUser(knex, TAG, 'submitter', 'bceid-basic'),
    friend: await insertUser(knex, TAG, 'friend'),
    member: await insertUser(knex, TAG, 'member'),
    twin: await insertUser(knex, TAG, 'twin'),
    reviewer: await insertUser(knex, TAG, 'reviewer'),
    noEmail: await insertUser(knex, TAG, 'noEmail'),
  };
  for (const key of ['submitter', 'friend', 'reviewer']) tokens[key] = users[key].payload;
  await knex('user').where('id', users.twin.id).update({ email: users.member.email });
  await knex('user').where('id', users.noEmail.id).update({ email: null });

  const idps = ['idir', 'bceid-basic'];
  forms = {
    open: await insertForm(knex, TAG, { idps, enableSubmitterDraft: true }),
    team: await insertForm(knex, TAG, { idps, enableSubmitterDraft: true, enableTeamMemberDraftShare: true }),
    tenant: await insertForm(knex, TAG, { idps, enableSubmitterDraft: true, enableTeamMemberDraftShare: true }),
  };
  const roles = [
    [forms.open, users.reviewer, 'submission_reviewer'],
    [forms.team, users.reviewer, 'submission_reviewer'],
    [forms.team, users.member, 'form_designer'],
  ];
  await knex('form_role_user').insert(roles.map(([form, user, role]) => ({ id: uuid.v4(), formId: form.formId, userId: user.id, role, createdBy: TAG })));
  await knex('form_tenant').insert({ id: uuid.v4(), formId: forms.tenant.formId, tenantId: uuid.v4(), createdBy: TAG });
  await knex('form_group').insert({ id: uuid.v4(), formId: forms.tenant.formId, groupId: uuid.v4(), createdBy: TAG });

  const app = express();
  app.use(express.json());
  app.use('/rbac', require('../../../src/forms/rbac/routes'));
  app.use('/submissions', require('../../../src/forms/submission/routes'));
  app.use(errorHandler);
  appRequest = request(app);
});

beforeEach(() => {
  jest.spyOn(emailService, 'submissionAssigned').mockResolvedValue({});
  jest.spyOn(emailService, 'submissionUnassigned').mockResolvedValue({});
  cstar.reset();
});

afterAll(async () => {
  try {
    if (knex) await removeRows(knex, TAG);
  } finally {
    cstar?.restore();
    jest.restoreAllMocks();
    if (knex) await knex.destroy();
  }
});

describe('PUT /rbac/submissions', () => {
  it('adds a user and emails their stored address', async () => {
    const id = await newDraft(forms.open);

    const response = await share(id, users.friend, ['submission_update', 'submission_read']);

    expect(response.status).toBe(200);
    expect(response.body.map((row) => row.userId).sort((a, b) => a.localeCompare(b))).toEqual([users.submitter.id, users.friend.id].sort((a, b) => a.localeCompare(b)));
    expect(await permissionsOf(id, users.friend)).toEqual(SHARED);
    expectProfiles(response);
    expect(emailService.submissionAssigned).toBeCalledTimes(1);
    expect(emailService.submissionAssigned).toBeCalledWith(forms.open.formId, { formSubmissionId: id }, users.friend.email, undefined);
    expect(emailService.submissionUnassigned).not.toBeCalled();
  });

  it('removes a user and emails their stored address', async () => {
    const id = await newDraft(forms.open, { sharedWith: [users.friend] });

    const response = await share(id, users.friend, []);

    expect(response.status).toBe(200);
    expect(response.body.map((row) => row.userId)).toEqual([users.submitter.id]);
    expect(await permissionsOf(id, users.friend)).toEqual([]);
    expect(emailService.submissionUnassigned).toBeCalledTimes(1);
    expect(emailService.submissionUnassigned).toBeCalledWith(forms.open.formId, { formSubmissionId: id }, users.friend.email, undefined);
    expect(emailService.submissionAssigned).not.toBeCalled();
  });

  it('lets a shared user remove themselves', async () => {
    const id = await newDraft(forms.open, { sharedWith: [users.friend] });

    const response = await share(id, users.friend, [], 'friend');

    expect(response.status).toBe(200);
    expect(await permissionsOf(id, users.friend)).toEqual([]);
  });

  it('adds a user with no stored address and sends no email', async () => {
    const id = await newDraft(forms.open);

    const response = await share(id, users.noEmail, SHARED);

    expect(response.status).toBe(200);
    expect(await permissionsOf(id, users.noEmail)).toEqual(SHARED);
    expectNoEmail();
  });

  it('sends no email when the removed user was not on the draft', async () => {
    const id = await newDraft(forms.open);

    const response = await share(id, users.friend, []);

    expect(response.status).toBe(200);
    expectNoEmail();
  });

  it.each([
    ['another submission permission', ['submission_read', 'submission_review']],
    ['the submitter permission', ['submission_create']],
    ['an unknown permission', ['nope']],
    ['a value that is not a list', 'submission_read'],
    ['no permissions', undefined],
  ])('refuses %s and keeps the current permissions', async (_name, permissions) => {
    const id = await newDraft(forms.open, { sharedWith: [users.friend] });

    const response = await share(id, users.friend, permissions);

    expect(response.status).toBe(422);
    expect(await permissionsOf(id, users.friend)).toEqual(SHARED);
    expectNoEmail();
  });

  it.each([
    ['no body', () => ({ userId: users.friend.id }), undefined, 'permissions must be a list of submission_read, submission_update.'],
    ['no user', () => ({}), { permissions: SHARED }, 'A valid userId is required.'],
    ['a user id that is not a uuid', () => ({ userId: 'nope' }), { permissions: SHARED }, BAD_DATA],
    ['a repeated user id', () => ({ userId: [users.friend.id, users.member.id] }), { permissions: SHARED }, BAD_DATA],
    ['a user that does not exist', () => ({ userId: uuid.v4() }), { permissions: SHARED }, 'Constraint Violation Error'],
  ])('refuses %s', async (_name, query, body, detail) => {
    const id = await newDraft(forms.open);

    const response = await put({ formSubmissionId: id, ...query() }, body);

    expect(response.status).toBe(422);
    expect(response.body.detail).toBe(detail);
    expect(await knex('form_submission_user').where('formSubmissionId', id)).toHaveLength(SUBMITTER_PERMISSIONS.length);
    expectNoEmail();
  });

  it.each([
    ['a shared user', 'friend', []],
    ['a shared user', 'friend', SHARED],
    ['a reviewer', 'reviewer', []],
    ['the submitter', 'submitter', []],
    ['the submitter', 'submitter', SHARED],
  ])("keeps the submitter's permissions when changed by %s (%s, %j)", async (_name, token, permissions) => {
    const id = await newDraft(forms.open, { sharedWith: [users.friend] });

    const response = await share(id, users.submitter, permissions, token);

    expect(response.status).toBe(422);
    expect(await permissionsOf(id, users.submitter)).toEqual(SUBMITTER_PERMISSIONS);
    expectNoEmail();
  });

  it('refuses to add the caller', async () => {
    const id = await newDraft(forms.open);

    const responses = [await share(id, users.reviewer, SHARED, 'reviewer'), await share(id, { id: users.reviewer.id.toUpperCase() }, SHARED, 'reviewer')];

    expect(responses.map((response) => response.status)).toEqual([422, 422]);
    expect(await permissionsOf(id, users.reviewer)).toEqual([]);
  });

  it.each([
    ['submitted', { draft: false }],
    ['deleted', { deleted: true }],
  ])('refuses a %s submission', async (_name, columns) => {
    const id = await newDraft(forms.open, { ...columns, sharedWith: [users.friend] });

    const responses = [await share(id, users.member, SHARED, 'reviewer'), await share(id, users.friend, [], 'reviewer')];

    expect(responses.map((response) => response.status)).toEqual([422, 422]);
    expect(await permissionsOf(id, users.member)).toEqual([]);
    expect(await permissionsOf(id, users.friend)).toEqual(SHARED);
    expectNoEmail();
  });

  it('accepts an id in upper case', async () => {
    const id = await newDraft(forms.open);

    const response = await share(id, { id: users.friend.id.toUpperCase() }, SHARED);

    expect(response.status).toBe(200);
    expect(await permissionsOf(id, users.friend)).toEqual(SHARED);
    expect(emailService.submissionAssigned).toBeCalledWith(forms.open.formId, { formSubmissionId: id }, users.friend.email, undefined);
  });

  it('leaves a shared user with read once the draft is submitted', async () => {
    const id = await newDraft(forms.open);
    await share(id, users.friend, SHARED);

    await submissionService.changeStatusState(id, { code: 'SUBMITTED' }, users.submitter);

    expect(await permissionsOf(id, users.friend)).toEqual(['submission_read']);
  });

  it('refuses a draft that is submitted while the request waits', async () => {
    const id = await newDraft(forms.open);
    const submit = await knex.transaction();
    let response;
    try {
      await submit('form_submission').where({ id }).update({ draft: false });
      const pending = share(id, users.friend, SHARED).then((result) => (response = result));
      const waiting = async () =>
        (await knex('pg_stat_activity').where({ datname: knex.client.database(), wait_event_type: 'Lock' }).whereILike('query', '%form_submission%for update%')).length > 0;
      const deadline = Date.now() + 10000;
      while (!response && Date.now() < deadline && !(await waiting())) await new Promise((resolve) => setTimeout(resolve, 20));
      expect(response).toBeUndefined();
      await submit.commit();
      await pending;
    } finally {
      if (!submit.isCompleted()) await submit.rollback();
    }

    expect(response.status).toBe(422);
    expect(await permissionsOf(id, users.friend)).toEqual([]);
  });

  describe('when only form members can be added', () => {
    it('adds a user with a role on the form', async () => {
      const id = await newDraft(forms.team);

      const response = await share(id, users.member, SHARED);

      expect(response.status).toBe(200);
      expect(await permissionsOf(id, users.member)).toEqual(SHARED);
    });

    it('refuses a user with no role', async () => {
      const id = await newDraft(forms.team);

      const responses = [await share(id, users.friend, SHARED), await share(id, users.twin, SHARED)];

      expect(responses.map((response) => response.status)).toEqual([422, 422]);
      expect(await knex('form_submission_user').where('formSubmissionId', id)).toHaveLength(SUBMITTER_PERMISSIONS.length);
      expectNoEmail();
    });

    it('removes a user with no role', async () => {
      const id = await newDraft(forms.team, { sharedWith: [users.friend] });

      const response = await share(id, users.friend, []);

      expect(response.status).toBe(200);
      expect(await permissionsOf(id, users.friend)).toEqual([]);
    });

    it('matches a user to the tenant groups by id', async () => {
      cstar.onGet(/\/shared-service-roles$/).reply(200, { data: { groups: [] } });
      cstar.onGet(/\/tenants\/[^/]+\/users$/).reply(200, { data: { users: [{ ssoUser: { ssoUserId: users.member.guid } }] } });
      const id = await newDraft(forms.tenant);

      const responses = [await share(id, users.member, SHARED), await share(id, users.twin, SHARED)];

      expect(responses.map((response) => response.status)).toEqual([200, 422]);
      expect(await permissionsOf(id, users.member)).toEqual(SHARED);
      expect(await permissionsOf(id, users.twin)).toEqual([]);
    });
  });
});

describe('GET /rbac/submissions', () => {
  it('lists the users on a draft', async () => {
    const id = await newDraft(forms.open, { sharedWith: [users.friend] });

    const response = await auth(appRequest.get('/rbac/submissions').query({ formSubmissionId: id }), 'submitter');

    expect(response.status).toBe(200);
    expect(response.body).toHaveLength(2);
    expectProfiles(response);
  });
});

describe('GET /rbac/form/user', () => {
  it('matches any user with the email to the tenant groups', async () => {
    cstar.onGet(/\/shared-service-roles$/).reply(200, { data: { groups: [] } });
    cstar.onGet(/\/tenants\/[^/]+\/users$/).reply(200, { data: { users: [{ ssoUser: { ssoUserId: users.twin.guid } }] } });
    const isMember = (query) => auth(appRequest.get('/rbac/form/user').query({ formId: forms.tenant.formId, ...query }), 'submitter');

    const responses = [
      await isMember({ email: users.member.email.toUpperCase() }),
      await isMember({ userId: users.twin.id }),
      await isMember({ email: users.friend.email }),
      await isMember({ userId: users.member.id }),
    ];

    expect(responses.map((response) => [response.status, response.body])).toEqual([
      [200, true],
      [200, true],
      [200, false],
      [200, false],
    ]);
  });
});

describe('submission access', () => {
  it('uses only create, delete, read and update from the submission', async () => {
    const id = await newDraft(forms.open);
    await addPermissions(id, users.friend, ['submission_read', 'submission_review']);

    const read = await auth(appRequest.get(`/submissions/${id}`), 'friend');
    const status = await auth(appRequest.get(`/submissions/${id}/status`), 'friend');
    const notes = await auth(appRequest.get(`/submissions/${id}/notes`), 'friend');

    expect([read.status, status.status, notes.status]).toEqual([200, 401, 401]);
  });
});
