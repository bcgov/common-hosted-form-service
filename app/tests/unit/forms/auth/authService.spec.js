const service = require('../../../../src/forms/auth/service');
const idpService = require('../../../../src/components/idpService');
const tenantService = require('../../../../src/components/tenantService');
const { User, UserFormAccess, FormGroup, FormSubmissionUserPermissions, Role, UserLoginHistory } = require('../../../../src/forms/common/models');
const { queryUtils } = require('../../../../src/forms/common/utils');

afterEach(() => {
  jest.clearAllMocks();
});

describe('parseToken', () => {
  it('returns a default object when an exception happens', async () => {
    const result = await idpService.parseToken(undefined);
    expect(result).toEqual({
      idpUserId: undefined,
      username: 'public',
      firstName: undefined,
      lastName: undefined,
      fullName: 'public',
      email: undefined,
      idp: 'public',
      public: true,
    });
  });
});

describe('formAccessToForm', () => {
  it('transforms the object', () => {
    const form = {
      formId: 1,
      formName: 2,
      formDescription: 3,
      labels: 4,
      idps: 5,
      active: 6,
      formVersionId: 7,
      version: 8,
      published: 9,
      versionUpdatedAt: 10,
      roles: 11,
      permissions: 12,
    };
    const result = service.formAccessToForm(form);
    expect(result).toMatchObject(form);
  });

  // Regression: whitelist mapper silently drops new fields if not added here.
  it('projects enableOfflineSubmission', () => {
    const out = service.formAccessToForm({ enableOfflineSubmission: true });
    expect(out.enableOfflineSubmission).toBe(true);

    const off = service.formAccessToForm({ enableOfflineSubmission: false });
    expect(off.enableOfflineSubmission).toBe(false);
  });
});

describe('login', () => {
  const resultSample = {
    user: 'me',
    idpHint: 'fake',
  };

  it('returns a currentUser object', async () => {
    idpService.parseToken = jest.fn().mockReturnValue({ idp: 'fake' });
    idpService.findByIdp = jest.fn().mockReturnValue({ idp: 'fake', code: 'fake' });
    service.getUserId = jest.fn().mockReturnValue({ user: 'me' });
    const token = 'token';
    const result = await service.login(token);
    expect(idpService.parseToken).toBeCalledTimes(1);
    expect(idpService.parseToken).toBeCalledWith(token);
    expect(service.getUserId).toBeCalledTimes(1);
    expect(service.getUserId).toBeCalledWith({ idp: 'fake' });
    expect(result).toBeTruthy();
    expect(result).toEqual(expect.objectContaining(resultSample));
  });

  it('works with no params supplied', async () => {
    const token = 'token';
    const result = await service.login(token);
    expect(result).toEqual(expect.objectContaining(resultSample));
  });

  it('uses canonicalCode for usernameIdp when IDP has extra.canonicalCode', async () => {
    idpService.parseToken = jest.fn().mockReturnValue({ idp: 'azureidir' });
    idpService.findByIdp = jest.fn().mockReturnValue({ idp: 'azureidir', code: 'azureidir', extra: { canonicalCode: 'idir' } });
    idpService.findByCode = jest.fn().mockReturnValue({ idp: 'idir', code: 'idir', extra: { sortOrder: 10 } });
    service.getUserId = jest.fn().mockReturnValue({ username: 'testuser', idpCode: 'azureidir' });

    const result = await service.login('token');

    expect(result.usernameIdp).toEqual('testuser@idir');
    expect(result.idpHint).toEqual('idir');
  });

  it('uses code for usernameIdp when no canonicalCode', async () => {
    idpService.parseToken = jest.fn().mockReturnValue({ idp: 'idir' });
    idpService.findByIdp = jest.fn().mockReturnValue({ idp: 'idir', code: 'idir', extra: { sortOrder: 10 } });
    service.getUserId = jest.fn().mockReturnValue({ username: 'testuser', idpCode: 'idir' });

    const result = await service.login('token');

    expect(result.usernameIdp).toEqual('testuser@idir');
    expect(result.idpHint).toEqual('idir');
  });

  it('omits usernameIdp when user has no idpCode', async () => {
    idpService.parseToken = jest.fn().mockReturnValue({ idp: 'public' });
    idpService.findByIdp = jest.fn().mockReturnValue({ idp: 'public', code: 'public', extra: {} });
    service.getUserId = jest.fn().mockReturnValue({ username: 'public', idpCode: null });

    const result = await service.login('token');

    expect(result.usernameIdp).toEqual('public');
  });
});

describe('recordLoginHistory', () => {
  it('inserts a record for an authenticated user', async () => {
    const whereRawMock = jest.fn().mockResolvedValue({});
    const mergeMock = jest.fn().mockReturnValue({ whereRaw: whereRawMock });
    const onConflictMock = jest.fn().mockReturnValue({ merge: mergeMock });
    const insertMock = jest.fn().mockReturnValue({ onConflict: onConflictMock });
    jest.spyOn(UserLoginHistory, 'query').mockReturnValue({ insert: insertMock });

    await service.recordLoginHistory('user-uuid', 'idir');

    expect(insertMock).toHaveBeenCalledWith(expect.objectContaining({ userId: 'user-uuid', idpCode: 'idir' }));
    expect(onConflictMock).toHaveBeenCalledWith(['userId', 'idpCode']);
    expect(mergeMock).toHaveBeenCalledWith(['lastLoginAt']);
  });

  it('skips insert for public idpCode', async () => {
    const querySpy = jest.spyOn(UserLoginHistory, 'query');

    await service.recordLoginHistory('user-uuid', 'public');

    expect(querySpy).not.toHaveBeenCalled();
  });

  it('does not throw when upsert fails', async () => {
    const insertMock = jest
      .fn()
      .mockReturnValue({ onConflict: jest.fn().mockReturnValue({ merge: jest.fn().mockReturnValue({ whereRaw: jest.fn().mockRejectedValue(new Error('db error')) }) }) });
    jest.spyOn(UserLoginHistory, 'query').mockReturnValue({ insert: insertMock });

    await expect(service.recordLoginHistory('user-uuid', 'idir')).resolves.not.toThrow();
  });
});

describe('getUserForms', () => {
  // Helper: creates a thenable query builder whose modify() returns itself
  const makeQueryObj = (resolvedItems) => {
    const queryObj = {
      modify: jest.fn().mockReturnThis(),
    };
    queryObj.then = (resolve, reject) => Promise.resolve(resolvedItems).then(resolve, reject);
    return queryObj;
  };

  it('personal path excludes tenanted forms from the list-all (My Forms) query', async () => {
    const userInfo = { id: 'user-1' };
    const items = [{ formId: 'personal-form', tenantId: null, idps: ['idir'], roles: [], permissions: [] }];

    jest.spyOn(queryUtils, 'defaultActiveOnly').mockReturnValue({ active: true });
    const queryObj = makeQueryObj(items);
    jest.spyOn(UserFormAccess, 'query').mockReturnValue(queryObj);
    jest.spyOn(Role, 'query').mockReturnValue({ withGraphFetched: jest.fn().mockResolvedValue([]) });
    const filterFormsSpy = jest.spyOn(service, 'filterForms').mockReturnValue(['personal-form']);

    const result = await service.getUserForms(userInfo, {});

    expect(queryObj.modify).toHaveBeenCalledWith('filterUserId', userInfo.id);
    // Migration is additive, so a migrated form keeps its roles and idps. Without this
    // the original owner (and every matching-IDP user) keeps seeing it in My Forms.
    expect(queryObj.modify).toHaveBeenCalledWith('filterNoTenant');
    expect(filterFormsSpy).toHaveBeenCalledWith(userInfo, items, undefined);
    expect(result).toEqual(['personal-form']);
  });

  it('personal path does NOT exclude tenanted forms on a single-form permission check', async () => {
    const userInfo = { id: 'user-1' };
    const items = [{ formId: 'group-form', tenantId: 'tenant-1', idps: [], roles: [], permissions: [] }];

    jest.spyOn(queryUtils, 'defaultActiveOnly').mockReturnValue({ formId: 'group-form', active: true });
    const queryObj = makeQueryObj(items);
    jest.spyOn(UserFormAccess, 'query').mockReturnValue(queryObj);
    jest.spyOn(Role, 'query').mockReturnValue({ withGraphFetched: jest.fn().mockResolvedValue([]) });
    jest.spyOn(service, 'filterForms').mockReturnValue(['group-form']);

    await service.getUserForms(userInfo, { formId: 'group-form' });

    expect(queryObj.modify).not.toHaveBeenCalledWith('filterNoTenant');
  });

  it('personal path: MIGRATED form (tenanted, idps retained) still resolves tenant group roles', async () => {
    // Regression for the migrated-form 401: group resolution used to require
    // idps.length === 0, which is never true for a form migrated out of classic CHEFS,
    // so group members fell through to {submission_create, form_read} and were denied.
    const userInfo = { id: 'user-1', idpHint: 'idir' };
    const headers = { authorization: 'Bearer token' };
    const items = [{ formId: 'migrated-form', tenantId: 'tenant-1', idps: ['idir'], roles: [], permissions: [] }];

    jest.spyOn(queryUtils, 'defaultActiveOnly').mockReturnValue({ formId: 'migrated-form', active: true });
    jest.spyOn(UserFormAccess, 'query').mockReturnValue(makeQueryObj(items));
    jest.spyOn(Role, 'query').mockReturnValue({
      withGraphFetched: jest.fn().mockResolvedValue([{ code: 'submission_reviewer', permissions: [{ code: 'submission_read' }] }]),
    });
    jest.spyOn(FormGroup, 'query').mockReturnValue({ modify: jest.fn().mockResolvedValue([{ groupId: 'group-1' }]) });
    jest.spyOn(tenantService, 'getUserTenantGroupsAndRoles').mockResolvedValue([{ id: 'group-1', roles: ['submission_reviewer'] }]);
    jest.spyOn(service, 'filterForms').mockImplementation((_u, i) => i);

    const result = await service.getUserForms(userInfo, { formId: 'migrated-form' }, headers);

    expect(tenantService.getUserTenantGroupsAndRoles).toHaveBeenCalledWith({ currentUser: userInfo, headers }, 'tenant-1');
    expect(result[0].permissions).toContain('submission_read');
  });

  it('asks CSTAR once per tenant, resolves every tenanted row, and leaves untenanted rows alone', async () => {
    const userInfo = { id: 'user-1', idpHint: 'idir' };
    const headers = { authorization: 'Bearer token' };
    const items = [
      { formId: 'f1', tenantId: 'tenant-1', idps: [], roles: [], permissions: [] },
      { formId: 'f1', tenantId: 'tenant-1', idps: [], roles: [], permissions: [] },
      { formId: 'f1', tenantId: 'tenant-2', idps: [], roles: [], permissions: [] },
      { formId: 'f1', tenantId: null, idps: ['idir'], roles: ['owner'], permissions: ['form_read'] },
    ];

    jest.spyOn(queryUtils, 'defaultActiveOnly').mockReturnValue({ formId: 'f1', active: true });
    jest.spyOn(UserFormAccess, 'query').mockReturnValue(makeQueryObj(items));
    jest.spyOn(Role, 'query').mockReturnValue({
      withGraphFetched: jest.fn().mockResolvedValue([{ code: 'submission_reviewer', permissions: [{ code: 'submission_read' }] }]),
    });
    jest.spyOn(FormGroup, 'query').mockReturnValue({ modify: jest.fn().mockResolvedValue([{ groupId: 'group-1' }]) });
    jest.spyOn(tenantService, 'getUserTenantGroupsAndRoles').mockResolvedValue([{ id: 'group-1', roles: ['submission_reviewer'] }]);
    jest.spyOn(service, 'filterForms').mockImplementation((_u, i) => i);

    const result = await service.getUserForms(userInfo, { formId: 'f1' }, headers);

    expect(tenantService.getUserTenantGroupsAndRoles).toHaveBeenCalledTimes(2);
    expect(tenantService.getUserTenantGroupsAndRoles).toHaveBeenCalledWith({ currentUser: userInfo, headers }, 'tenant-1');
    expect(tenantService.getUserTenantGroupsAndRoles).toHaveBeenCalledWith({ currentUser: userInfo, headers }, 'tenant-2');
    expect(result.slice(0, 3).map((i) => i.permissions)).toEqual([['submission_read'], ['submission_read'], ['submission_read']]);
    expect(result[3]).toMatchObject({ roles: ['owner'], permissions: ['form_read'] });
  });

  it('a tenanted form grants no roles when groups cannot be checked, instead of falling back to legacy team roles', async () => {
    // Migration leaves form_role_user in place. If those rows were honoured whenever the
    // group check could not run, the old team would keep the access the migration screen
    // told them they had lost.
    const userInfo = { id: 'user-1', idpHint: 'idir' };
    const items = [{ formId: 'migrated-form', tenantId: 'tenant-1', idps: ['idir'], roles: ['owner'], permissions: ['form_update', 'submission_read'] }];

    jest.spyOn(queryUtils, 'defaultActiveOnly').mockReturnValue({ formId: 'migrated-form', active: true });
    jest.spyOn(UserFormAccess, 'query').mockReturnValue(makeQueryObj(items));
    jest.spyOn(Role, 'query').mockReturnValue({ withGraphFetched: jest.fn().mockResolvedValue([]) });
    const tenantSpy = jest.spyOn(tenantService, 'getUserTenantGroupsAndRoles');
    jest.spyOn(service, 'filterForms').mockImplementation((_u, i) => i);

    // No headers → no way to ask CSTAR.
    const result = await service.getUserForms(userInfo, { formId: 'migrated-form' });

    expect(tenantSpy).not.toHaveBeenCalled();
    expect(result[0].roles).toEqual([]);
    expect(result[0].permissions).toEqual([]);
  });

  it('leaves a personal form’s roles untouched when there are no headers', async () => {
    const userInfo = { id: 'user-1', idpHint: 'idir' };
    const items = [{ formId: 'personal-form', tenantId: null, idps: ['idir'], roles: ['owner'], permissions: ['form_update'] }];

    jest.spyOn(queryUtils, 'defaultActiveOnly').mockReturnValue({ formId: 'personal-form', active: true });
    jest.spyOn(UserFormAccess, 'query').mockReturnValue(makeQueryObj(items));
    jest.spyOn(Role, 'query').mockReturnValue({ withGraphFetched: jest.fn().mockResolvedValue([]) });
    jest.spyOn(service, 'filterForms').mockImplementation((_u, i) => i);

    const result = await service.getUserForms(userInfo, { formId: 'personal-form' });

    expect(result[0].permissions).toEqual(['form_update']);
  });

  it('surfaces a 502 (not 503, which trips the global outage overlay) rather than silently denying access when the group lookup fails', async () => {
    // A failed lookup must not be read as "user is in no groups" — that collapses every
    // permission and reports a service outage as an authorization error.
    const userInfo = { id: 'user-1' };
    const headers = { authorization: 'Bearer token' };
    const items = [{ formId: 'group-form', tenantId: 'tenant-1', idps: [], roles: [], permissions: [] }];

    jest.spyOn(queryUtils, 'defaultActiveOnly').mockReturnValue({ formId: 'group-form', active: true });
    jest.spyOn(UserFormAccess, 'query').mockReturnValue(makeQueryObj(items));
    jest.spyOn(Role, 'query').mockReturnValue({ withGraphFetched: jest.fn().mockResolvedValue([]) });
    jest.spyOn(tenantService, 'getUserTenantGroupsAndRoles').mockRejectedValue(new Error('CSTAR unreachable'));

    await expect(service.getUserForms(userInfo, { formId: 'group-form' }, headers)).rejects.toMatchObject({ status: 502 });
  });

  it('personal path: tenanted form with IDIR IDP is included in query results when no tenant header', async () => {
    const userInfo = { id: 'user-1', idpHint: 'idir' };
    const items = [{ formId: 'tenanted-form', tenantId: 'tenant-1', idps: ['idir'], roles: [], permissions: [] }];

    jest.spyOn(queryUtils, 'defaultActiveOnly').mockReturnValue({ active: true });
    const queryObj = makeQueryObj(items);
    jest.spyOn(UserFormAccess, 'query').mockReturnValue(queryObj);
    jest.spyOn(Role, 'query').mockReturnValue({ withGraphFetched: jest.fn().mockResolvedValue([]) });
    const filterFormsSpy = jest.spyOn(service, 'filterForms').mockReturnValue(['tenanted-form']);

    // No headers — simulates submitter on /form/submit where x-tenant-id is stripped
    const result = await service.getUserForms(userInfo, { formId: 'tenanted-form' });

    expect(filterFormsSpy).toHaveBeenCalledWith(userInfo, items, undefined);
    expect(result).toEqual(['tenanted-form']);
  });

  it('personal path: tenanted group-only form is skipped gracefully when no headers (no throw, no tenant service call)', async () => {
    const userInfo = { id: 'user-1' };
    const items = [{ formId: 'group-form', tenantId: 'tenant-1', idps: [], roles: [], permissions: [] }];

    jest.spyOn(queryUtils, 'defaultActiveOnly').mockReturnValue({ active: true });
    const queryObj = makeQueryObj(items);
    jest.spyOn(UserFormAccess, 'query').mockReturnValue(queryObj);
    jest.spyOn(Role, 'query').mockReturnValue({ withGraphFetched: jest.fn().mockResolvedValue([]) });
    const tenantSpy = jest.spyOn(tenantService, 'getUserTenantGroupsAndRoles');
    jest.spyOn(service, 'filterForms').mockReturnValue([]);

    // Should not throw and should not attempt to fetch tenant groups
    await expect(service.getUserForms(userInfo, {})).resolves.toEqual([]);
    expect(tenantSpy).not.toHaveBeenCalled();
  });

  it('personal path: group-only form without formId param does not resolve tenant roles (list-all / My Forms case)', async () => {
    const userInfo = { id: 'user-1' };
    const headers = { authorization: 'Bearer token' };
    const items = [{ formId: 'group-form', tenantId: 'tenant-1', idps: [], roles: [], permissions: [] }];

    jest.spyOn(queryUtils, 'defaultActiveOnly').mockReturnValue({ active: true });
    const queryObj = makeQueryObj(items);
    jest.spyOn(UserFormAccess, 'query').mockReturnValue(queryObj);
    const tenantSpy = jest.spyOn(tenantService, 'getUserTenantGroupsAndRoles');
    jest.spyOn(service, 'filterForms').mockReturnValue([]);

    // No formId in params → list-all path (My Forms). Group-only forms must stay
    // unresolved so they are excluded outside of an actively selected tenant context.
    const result = await service.getUserForms(userInfo, {}, headers);

    expect(tenantSpy).not.toHaveBeenCalled();
    expect(result).toEqual([]);
  });

  it('personal path: group-only form WITH formId param resolves tenant roles via form own tenantId (single-form permission check)', async () => {
    const userInfo = { id: 'user-1' };
    const headers = { authorization: 'Bearer token' };
    const items = [{ formId: 'group-form', tenantId: 'tenant-1', idps: [], roles: [], permissions: [] }];

    jest.spyOn(queryUtils, 'defaultActiveOnly').mockReturnValue({ formId: 'group-form', active: true });
    const queryObj = makeQueryObj(items);
    jest.spyOn(UserFormAccess, 'query').mockReturnValue(queryObj);
    jest.spyOn(Role, 'query').mockReturnValue({
      withGraphFetched: jest.fn().mockResolvedValue([{ code: 'submission_reviewer', permissions: [{ code: 'submission_read' }] }]),
    });
    jest.spyOn(FormGroup, 'query').mockReturnValue({ modify: jest.fn().mockResolvedValue([{ groupId: 'group-1' }]) });
    jest.spyOn(tenantService, 'getUserTenantGroupsAndRoles').mockResolvedValue([{ id: 'group-1', roles: ['submission_reviewer'] }]);
    jest.spyOn(service, 'filterForms').mockReturnValue(['group-form']);

    // formId in params → single-form permission check (e.g. hasFormPermissions on
    // /form/submit or /user/draft which never send x-tenant-id). Roles must be
    // resolved using the form's own tenantId so legitimate group members get access.
    const result = await service.getUserForms(userInfo, { formId: 'group-form' }, headers);

    expect(tenantService.getUserTenantGroupsAndRoles).toHaveBeenCalledWith({ currentUser: userInfo, headers }, 'tenant-1');
    expect(result).toEqual(['group-form']);
  });

  it('returns filtered tenant forms and enriches with tenant roles/permissions when headers are provided', async () => {
    const userInfo = { id: 'user-1', tenantId: 'tenant-1' };
    const headers = { authorization: 'Bearer token' };
    const params = { formId: 'form-1', accessLevels: ['team'] };
    const normalizedParams = { ...params, active: true };
    const items = [
      { formId: 'form-1', roles: [], permissions: [] },
      { formId: 'form-2', roles: [], permissions: [] },
    ];

    const defaultActiveSpy = jest.spyOn(queryUtils, 'defaultActiveOnly').mockReturnValue(normalizedParams);

    const queryObj = {
      modify: jest.fn((name) => {
        if (name === 'filterTenantId') return Promise.resolve(items);
        return queryObj;
      }),
    };
    const querySpy = jest.spyOn(UserFormAccess, 'query').mockReturnValue(queryObj);

    const formGroupQueryObj = { modify: jest.fn().mockResolvedValue([{ groupId: 'group-1' }]) };
    jest.spyOn(FormGroup, 'query').mockReturnValue(formGroupQueryObj);

    const userGroupsSpy = jest.spyOn(tenantService, 'getUserTenantGroupsAndRoles').mockResolvedValue([{ id: 'group-1', roles: ['form_admin'] }]);
    jest.spyOn(Role, 'query').mockReturnValue({
      withGraphFetched: jest.fn().mockResolvedValue([
        {
          code: 'form_admin',
          permissions: [{ code: 'form_read' }],
        },
      ]),
    });

    const filterFormsSpy = jest.spyOn(service, 'filterForms').mockReturnValue(['filtered']);

    const result = await service.getUserForms(userInfo, params, headers);

    expect(defaultActiveSpy).toHaveBeenCalledWith(params);
    expect(querySpy).toHaveBeenCalledTimes(1);
    expect(queryObj.modify).toHaveBeenNthCalledWith(1, 'filterUserId', userInfo.id);
    expect(queryObj.modify).toHaveBeenNthCalledWith(2, 'filterFormId', normalizedParams.formId);
    expect(queryObj.modify).toHaveBeenNthCalledWith(3, 'filterActive', normalizedParams.active);
    expect(queryObj.modify).toHaveBeenNthCalledWith(4, 'filterTenantId', userInfo.tenantId);

    expect(userGroupsSpy).toHaveBeenCalledTimes(1);
    expect(userGroupsSpy).toHaveBeenCalledWith({ currentUser: userInfo, headers }, userInfo.tenantId);
    expect(items[0]).toMatchObject({ roles: ['form_admin'], permissions: ['form_read'] });
    expect(items[1]).toMatchObject({ roles: ['form_admin'], permissions: ['form_read'] });

    expect(filterFormsSpy).toHaveBeenCalledWith(userInfo, items, normalizedParams.accessLevels);
    expect(result).toEqual(['filtered']);
  });
});

describe('checkSubmissionPermission', () => {
  const currentUser = { id: 'u', public: false };
  let builder;
  let query;

  beforeEach(() => {
    builder = { modify: jest.fn().mockReturnThis(), first: jest.fn().mockResolvedValue({ userId: 'u' }) };
    query = jest.spyOn(FormSubmissionUserPermissions, 'query').mockReturnValue(builder);
  });

  afterEach(() => {
    query.mockRestore();
  });

  it.each([
    ['submission_create', true],
    ['submission_delete', true],
    ['submission_read', true],
    ['submission_update', true],
    ['submission_review', false],
    ['form_read', false],
  ])('should look up %s: %s', async (permission, lookedUp) => {
    expect(!!(await service.checkSubmissionPermission(currentUser, 's', [permission]))).toBe(lookedUp);

    expect(query).toBeCalledTimes(lookedUp ? 1 : 0);
  });

  it('should look up only the permissions a user can hold on a submission', async () => {
    await service.checkSubmissionPermission(currentUser, 's', ['form_read', 'submission_read']);

    expect(builder.modify).toBeCalledWith('filterSubmissionId', 's');
    expect(builder.modify).toBeCalledWith('filterUserId', 'u');
    expect(builder.modify).toBeCalledWith('filterByPermissions', ['submission_read']);
  });

  it('should be false with no permissions', async () => {
    expect(await service.checkSubmissionPermission(currentUser, 's', [])).toBe(false);
    expect(query).not.toBeCalled();
  });

  it('should be false for a public user', async () => {
    expect(await service.checkSubmissionPermission({ public: true }, 's', ['submission_read'])).toBe(false);
    expect(query).not.toBeCalled();
  });
});

describe('updateUser', () => {
  it('clears stale when an existing user logs in', async () => {
    const trx = {
      commit: jest.fn().mockResolvedValue(),
      rollback: jest.fn().mockResolvedValue(),
    };
    const patchAndFetchById = jest.fn().mockResolvedValue({});
    const startTransactionSpy = jest.spyOn(User, 'startTransaction').mockResolvedValue(trx);
    const querySpy = jest.spyOn(User, 'query').mockReturnValue({ patchAndFetchById });
    const readUserSpy = jest.spyOn(service, 'readUser').mockResolvedValue({});
    const data = {
      idpUserId: 'idir-guid',
      keycloakId: 'keycloak-guid',
      username: 'testuser',
      fullName: 'Test User',
      email: 'test@example.com',
      firstName: 'Test',
      lastName: 'User',
      idp: 'idir',
    };

    await service.updateUser('user-id', data);

    expect(patchAndFetchById).toHaveBeenCalledWith('user-id', expect.objectContaining({ idpCode: 'idir', stale: false }));
    expect(trx.commit).toHaveBeenCalledTimes(1);

    startTransactionSpy.mockRestore();
    querySpy.mockRestore();
    readUserSpy.mockRestore();
  });
});
