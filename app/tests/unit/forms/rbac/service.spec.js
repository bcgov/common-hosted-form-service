const service = require('../../../../src/forms/rbac/service');
const authService = require('../../../../src/forms/auth/service');
const tenantService = require('../../../../src/components/tenantService');
const { FormMigrationLog, FormRoleUser, FormSubmission, FormSubmissionUser, UserFormAccess, UserSubmissions } = require('../../../../src/forms/common/models');

jest.mock('~/forms/common/models');

afterEach(() => {
  jest.restoreAllMocks();
});

describe('getCurrentUser', () => {
  it('should return a current user', async () => {
    const userInfo = {
      idpUserId: undefined,
      keycloakId: undefined,
      username: 'public',
      firstName: undefined,
      lastName: undefined,
      fullName: 'public',
      email: undefined,
      idp: 'public',
      public: true,
    };
    const result = await service.getCurrentUser(userInfo);
    expect(result).toBeTruthy();
    expect(result).toMatchObject(userInfo);
  });

  it('should return an empty object', async () => {
    const userInfo = undefined;
    const result = await service.getCurrentUser(userInfo);
    expect(result).toBeTruthy();
    expect(result).toMatchObject({});
  });
});

describe('_markMigratedForms', () => {
  it('flags only the forms that have a migration record', async () => {
    // Inside a tenant's list every form is group-controlled, so "uses groups" is true of
    // every row. Whether it was migrated is the part that actually varies.
    FormMigrationLog.query = jest.fn().mockReturnValue({
      whereIn: jest.fn().mockReturnValue({
        distinct: jest.fn().mockResolvedValue([{ formId: 'migrated-form' }]),
      }),
    });

    const result = await service._markMigratedForms([
      { formId: 'migrated-form', tenantId: 'tenant-1' },
      { formId: 'native-form', tenantId: 'tenant-1' },
    ]);

    expect(result.find((f) => f.formId === 'migrated-form').migrated).toBe(true);
    expect(result.find((f) => f.formId === 'native-form').migrated).toBe(false);
  });

  it('skips the lookup entirely when no form is tenanted', async () => {
    FormMigrationLog.query = jest.fn();

    const result = await service._markMigratedForms([{ formId: 'personal-form', tenantId: null }]);

    expect(FormMigrationLog.query).not.toHaveBeenCalled();
    expect(result[0].migrated).toBe(false);
  });

  it('uses a single query for the whole page rather than one per form', async () => {
    const whereIn = jest.fn().mockReturnValue({ distinct: jest.fn().mockResolvedValue([]) });
    FormMigrationLog.query = jest.fn().mockReturnValue({ whereIn });

    await service._markMigratedForms([
      { formId: 'a', tenantId: 't' },
      { formId: 'b', tenantId: 't' },
      { formId: 'c', tenantId: 't' },
    ]);

    expect(FormMigrationLog.query).toHaveBeenCalledTimes(1);
    expect(whereIn).toHaveBeenCalledWith('formId', ['a', 'b', 'c']);
  });
});

describe('getCurrentUserForms', () => {
  it('should return empty list without currentUser', async () => {
    const userInfo = undefined;
    const result = await service.getCurrentUserForms(userInfo);
    expect(result).toBeTruthy();
    expect(result).toMatchObject([]);
  });
  it('should return empty list with invalid currentUser', async () => {
    const userInfo = { msg: 'no valid currentUser attributes' };
    const result = await service.getCurrentUserForms(userInfo);
    expect(result).toBeTruthy();
    expect(result).toMatchObject([]);
  });
  it('should use public access level for public user', async () => {
    authService.getUserForms = jest.fn().mockResolvedValueOnce([]);
    authService.filterForms = jest.fn().mockResolvedValueOnce([]);
    const userInfo = { public: true };
    const result = await service.getCurrentUserForms(userInfo);
    expect(result).toBeTruthy();
    expect(result).toMatchObject([]);
    expect(authService.getUserForms).toBeCalledWith(userInfo, { active: true }, null); // current user, no params (always active), no headers
    expect(authService.filterForms).toBeCalledWith(userInfo, [], ['public']); // current user, forms, public access level
  });
  it('should use public access level for public param', async () => {
    authService.getUserForms = jest.fn().mockResolvedValueOnce([]);
    authService.filterForms = jest.fn().mockResolvedValueOnce([]);
    const userInfo = { public: false };
    const params = { public: true };
    const result = await service.getCurrentUserForms(userInfo, params);
    expect(result).toBeTruthy();
    expect(result).toMatchObject([]);
    expect(authService.getUserForms).toBeCalledWith(userInfo, { ...params, active: true }, null); // current user, params + active, no headers
    expect(authService.filterForms).toBeCalledWith(userInfo, [], ['public']); // current user, forms, public access level
  });
  it('should use idp access level for idp param', async () => {
    authService.getUserForms = jest.fn().mockResolvedValueOnce([]);
    authService.filterForms = jest.fn().mockResolvedValueOnce([]);
    const userInfo = { public: false };
    const params = { idp: true };
    const result = await service.getCurrentUserForms(userInfo, params);
    expect(result).toBeTruthy();
    expect(result).toMatchObject([]);
    expect(authService.getUserForms).toBeCalledWith(userInfo, { ...params, active: true }, null); // current user, params + active, no headers
    expect(authService.filterForms).toBeCalledWith(userInfo, [], ['idp']); // current user, forms, idp access level
  });
  it('should use team access level for team param', async () => {
    authService.getUserForms = jest.fn().mockResolvedValueOnce([]);
    authService.filterForms = jest.fn().mockResolvedValueOnce([]);
    const userInfo = { public: false };
    const params = { team: true };
    const result = await service.getCurrentUserForms(userInfo, params);
    expect(result).toBeTruthy();
    expect(result).toMatchObject([]);
    expect(authService.getUserForms).toBeCalledWith(userInfo, { ...params, active: true }, null); // current user, params + active, no headers
    expect(authService.filterForms).toBeCalledWith(userInfo, [], ['team']); // current user, forms, team access level
  });
  it('should use no access level with invalid params', async () => {
    authService.getUserForms = jest.fn().mockResolvedValueOnce([]);
    authService.filterForms = jest.fn().mockResolvedValueOnce([]);
    const userInfo = { public: false };
    const params = { bogus: true };
    const result = await service.getCurrentUserForms(userInfo, params);
    expect(result).toBeTruthy();
    expect(result).toMatchObject([]);
    expect(authService.getUserForms).toBeCalledWith(userInfo, { ...params, active: true }, null); // current user, params + active, no headers
    expect(authService.filterForms).toBeCalledWith(userInfo, [], []); // current user, forms, no access level filters
  });

  it('should pass headers through to authService.getUserForms when provided', async () => {
    authService.getUserForms = jest.fn().mockResolvedValueOnce([]);
    authService.filterForms = jest.fn().mockResolvedValueOnce([]);
    const userInfo = { public: false };
    const params = { team: true };
    const headers = { authorization: 'Bearer token' };

    const result = await service.getCurrentUserForms(userInfo, params, headers);

    expect(result).toBeTruthy();
    expect(result).toMatchObject([]);
    expect(authService.getUserForms).toBeCalledWith(userInfo, { ...params, active: true }, headers);
    expect(authService.filterForms).toBeCalledWith(userInfo, [], ['team']);
  });
});

describe('form user queries', () => {
  let builder;

  beforeEach(() => {
    builder = { modify: jest.fn().mockReturnThis() };
    UserFormAccess.query = jest.fn().mockReturnValue(builder);
  });

  it.each([
    [{ formId: 'f' }, [undefined, undefined, undefined]],
    [{ formId: 'f', idps: '*' }, [undefined, undefined, undefined]],
    [{ formId: 'f', roles: 'owner', permissions: 'form_read' }, [undefined, 'owner', 'form_read']],
  ])('getFormTeam should need a role and ignore idps for %j', async (params, access) => {
    await service.getFormTeam(params);

    expect(builder.modify).toBeCalledWith('filterFormId', 'f');
    expect(builder.modify).toBeCalledWith('filterActive', true);
    expect(builder.modify).toBeCalledWith('filterByAccess', ...access);
    expect(builder.modify).toBeCalledWith('filterHasRole');
  });

  it.each(['getFormUsers', 'getUserForms'])('%s should keep every access filter and not need a role', async (name) => {
    await service[name]({ formId: 'f', idps: 'idir', roles: 'owner', permissions: 'form_read' });

    expect(builder.modify).toBeCalledWith('filterByAccess', 'idir', 'owner', 'form_read');
    expect(builder.modify).not.toBeCalledWith('filterHasRole');
  });
});

describe('isFormTeamMember', () => {
  let builder;

  beforeEach(() => {
    builder = { modify: jest.fn().mockReturnThis(), first: jest.fn().mockResolvedValue(undefined) };
    UserFormAccess.query = jest.fn().mockReturnValue(builder);
  });

  it.each([
    [undefined, { email: 'a@example.com' }],
    ['f', { email: undefined }],
    ['f', { id: undefined }],
  ])('should be false without a form and user (%s, %j)', async (formId, target) => {
    expect(await service.isFormTeamMember(formId, target)).toBe(false);
    expect(UserFormAccess.query).not.toBeCalled();
  });

  it('should match the whole email of a user with a role on an active form', async () => {
    builder.first.mockResolvedValue({ userId: 'u' });

    expect(await service.isFormTeamMember('f', { email: 'a@example.com' })).toBe(true);
    expect(builder.modify).toBeCalledWith('filterFormId', 'f');
    expect(builder.modify).toBeCalledWith('filterActive', true);
    expect(builder.modify).toBeCalledWith('filterEmailExact', 'a@example.com');
    expect(builder.modify).toBeCalledWith('filterByAccess', undefined, '*', undefined);
  });

  it('should match a user by id', async () => {
    builder.first.mockResolvedValue({ userId: 'u' });

    expect(await service.isFormTeamMember('f', { id: 'u' })).toBe(true);
    expect(builder.modify).toBeCalledWith('filterUserId', 'u');
  });

  it('should be false when no user matches', async () => {
    expect(await service.isFormTeamMember('f', { email: 'a@example.com' })).toBe(false);
  });
});

describe('isFormMember', () => {
  const req = { headers: {} };
  const target = { email: 'a@example.com' };

  it.each([
    [true, false, true],
    [false, true, false],
    [null, true, true],
    [null, false, false],
  ])('should use the tenant groups (%s) before the form team (%s)', async (inGroups, onTeam, expected) => {
    jest.spyOn(tenantService, 'isUserInFormGroups').mockResolvedValue(inGroups);
    jest.spyOn(service, 'isFormTeamMember').mockResolvedValue(onTeam);

    expect(await service.isFormMember(req, 'f', target)).toBe(expected);
    expect(tenantService.isUserInFormGroups).toBeCalledWith(req, 'f', target);
    if (inGroups === null) expect(service.isFormTeamMember).toBeCalledWith('f', target);
    else expect(service.isFormTeamMember).not.toBeCalled();
  });

  it('should pass on an error from the tenant groups', async () => {
    const error = new Error('failed');
    jest.spyOn(tenantService, 'isUserInFormGroups').mockRejectedValue(error);
    jest.spyOn(service, 'isFormTeamMember').mockResolvedValue(true);

    await expect(service.isFormMember(req, 'f', target)).rejects.toBe(error);
  });
});

describe('getSubmissionUsers', () => {
  it('should fetch the profile of each user', async () => {
    const builder = { modify: jest.fn().mockReturnThis(), withGraphFetched: jest.fn().mockReturnThis() };
    UserSubmissions.query = jest.fn().mockReturnValue(builder);

    await service.getSubmissionUsers({ formSubmissionId: 's', userId: 'u' });

    expect(builder.withGraphFetched).toBeCalledWith('user(selectProfile)');
    expect(builder.modify).toBeCalledWith('filterFormSubmissionId', 's');
    expect(builder.modify).toBeCalledWith('filterUserId', 'u');
  });
});

describe('setUserForms', () => {
  const currentUser = { usernameIdp: 'me@idir' };
  const owner = { formId: 'f', userId: 'u', role: 'owner' };
  const trx = { commit: jest.fn(), rollback: jest.fn() };
  let owners;
  let rows;

  beforeEach(() => {
    trx.commit.mockReset();
    trx.rollback.mockReset();
    owners = [owner];
    rows = { delete: jest.fn().mockReturnThis(), where: jest.fn().mockReturnThis(), insert: jest.fn().mockResolvedValue([]), then: jest.fn((done) => done(owners)) };
    FormRoleUser.startTransaction = jest.fn().mockResolvedValue(trx);
    FormRoleUser.query = jest.fn().mockReturnValue(rows);
    jest.spyOn(service, 'getUserForms').mockResolvedValue(['forms']);
  });

  it.each(['u', 'U'])('should keep the only owner for the user id %s', async (userId) => {
    await expect(service.setUserForms(userId, 'f', [{ ...owner, userId, role: 'team_manager' }], currentUser)).rejects.toMatchObject({ status: 400 });

    expect(FormRoleUser.startTransaction).not.toBeCalled();
  });

  it.each([
    ['the only owner who stays an owner', [owner], [owner]],
    ['one of two owners', [owner, { ...owner, userId: 'other' }], []],
    ['a user who is not the owner', [{ ...owner, userId: 'other' }], []],
  ])('should change the roles of %s', async (_name, current, roles) => {
    owners = current;

    expect(await service.setUserForms('u', 'f', roles, currentUser)).toEqual(['forms']);

    expect(rows.delete).toBeCalledTimes(1);
    expect(rows.insert).toBeCalledTimes(roles.length ? 1 : 0);
    expect(trx.commit).toBeCalledTimes(1);
  });
});

// The database rules are covered by tests/integration/forms/submissionSharing.spec.js
describe('modifySubmissionUser', () => {
  const submissionId = '11111111-1111-4111-8111-111111111111';
  const userId = 'abcdefab-1111-4111-8111-222222222222';
  const currentUser = { id: 'abcdefab-1111-4111-8111-333333333333', usernameIdp: 'me@idir' };
  const trx = { commit: jest.fn(), rollback: jest.fn() };
  let draft;
  let submitter;
  let findDraft;
  let rows;

  beforeEach(() => {
    trx.commit.mockReset();
    trx.rollback.mockReset();
    draft = { id: submissionId };
    submitter = undefined;
    findDraft = jest.fn().mockReturnValue({ forUpdate: jest.fn(async () => draft) });
    FormSubmission.query = jest.fn().mockReturnValue({ select: jest.fn().mockReturnValue({ findOne: findDraft }) });
    rows = { findOne: jest.fn(async () => submitter), delete: jest.fn().mockReturnThis(), where: jest.fn().mockResolvedValue(1), insert: jest.fn().mockResolvedValue([]) };
    FormSubmissionUser.startTransaction = jest.fn().mockResolvedValue(trx);
    FormSubmissionUser.query = jest.fn().mockReturnValue(rows);
    jest.spyOn(service, 'getSubmissionUsers').mockResolvedValue(['users']);
  });

  it.each([
    ['no user', undefined, ['submission_read']],
    ['a user id that is not a uuid', 'nope', ['submission_read']],
    ['no permissions', userId, undefined],
    ['permissions that are not a list', userId, 'submission_read'],
    ['an unknown permission', userId, ['submission_read', 'nope']],
    ['another submission permission', userId, ['submission_read', 'submission_delete']],
    ['the submitter permission', userId, ['submission_create']],
    ['the caller', currentUser.id, ['submission_read']],
    ['the caller in any case', currentUser.id.toUpperCase(), ['submission_read']],
  ])('should refuse %s', async (_name, target, permissions) => {
    await expect(service.modifySubmissionUser(submissionId, target, permissions, currentUser)).rejects.toMatchObject({ status: 422 });

    expect(FormSubmissionUser.startTransaction).not.toBeCalled();
  });

  it.each([
    ['a submission that is not a draft', () => (draft = undefined)],
    ['the submitter', () => (submitter = { userId })],
  ])('should refuse %s and change nothing', async (_name, setup) => {
    setup();

    await expect(service.modifySubmissionUser(submissionId, userId, [], currentUser)).rejects.toMatchObject({ status: 422 });

    expect(rows.delete).not.toBeCalled();
    expect(rows.insert).not.toBeCalled();
    expect(trx.commit).not.toBeCalled();
    expect(trx.rollback).toBeCalledTimes(1);
  });

  it('should replace the permissions, once each', async () => {
    const result = await service.modifySubmissionUser(submissionId, userId, ['submission_update', 'submission_read', 'submission_read'], currentUser);

    expect(result).toEqual(['users']);
    expect(findDraft).toBeCalledWith({ id: submissionId, draft: true, deleted: false });
    expect(rows.findOne).toBeCalledWith({ formSubmissionId: submissionId, userId, permission: 'submission_create' });
    expect(rows.where).toBeCalledWith({ formSubmissionId: submissionId, userId });
    expect(FormSubmission.query.mock.calls).toEqual([[trx]]);
    expect(FormSubmissionUser.query.mock.calls).toEqual([[trx], [trx], [trx]]);
    expect(rows.insert).toBeCalledWith(
      ['submission_update', 'submission_read'].map((permission) => ({ id: expect.any(String), formSubmissionId: submissionId, userId, createdBy: 'me@idir', permission }))
    );
    expect(trx.commit).toBeCalledTimes(1);
  });

  it.each([
    ['delete', () => rows.where.mockRejectedValue(new Error('SQL Error'))],
    ['insert', () => rows.insert.mockRejectedValue(new Error('SQL Error'))],
  ])('should roll back when the %s fails', async (_name, setup) => {
    setup();

    await expect(service.modifySubmissionUser(submissionId, userId, ['submission_read'], currentUser)).rejects.toThrow('SQL Error');

    expect(trx.commit).not.toBeCalled();
    expect(trx.rollback).toBeCalledTimes(1);
  });

  it('should pass on an error from the commit', async () => {
    trx.commit.mockRejectedValue(new Error('SQL Error'));

    await expect(service.modifySubmissionUser(submissionId, userId, [], currentUser)).rejects.toThrow('SQL Error');

    expect(service.getSubmissionUsers).not.toBeCalled();
  });

  it.each([
    ['another user', userId],
    ['the caller', currentUser.id],
  ])('should remove %s', async (_name, target) => {
    await service.modifySubmissionUser(submissionId, target, [], currentUser);

    expect(rows.where).toBeCalledWith({ formSubmissionId: submissionId, userId: target });
    expect(rows.insert).not.toBeCalled();
    expect(trx.commit).toBeCalledTimes(1);
  });
});
