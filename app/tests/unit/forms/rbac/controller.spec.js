const controller = require('../../../../src/forms/rbac/controller');
const service = require('../../../../src/forms/rbac/service');
const emailService = require('../../../../src/forms/email/emailService');
const formService = require('../../../../../app/src/forms/submission/service');
const tenantService = require('../../../../src/components/tenantService');
const userService = require('../../../../src/forms/user/service');

jest.mock('../../../../src/forms/rbac/service');
jest.mock('../../../../src/components/tenantService');
jest.mock('../../../../src/forms/user/service');
jest.mock('../../../../src/forms/common/models', () => ({
  Form: { query: jest.fn() },
  FormMigrationLog: { query: jest.fn() },
  FormTenant: { query: jest.fn() },
  FormSubmissionUser: { knex: jest.fn() },
}));
const { Form, FormMigrationLog, FormTenant, FormSubmissionUser } = require('../../../../src/forms/common/models');

afterEach(() => {
  jest.restoreAllMocks();
  jest.clearAllMocks();
});

describe('getSubmissionUsers', () => {
  const req = {
    query: { formSubmissionId: '1', userId: '2' },
    body: { permissions: [] },
    currentUser: {},
    headers: { referer: 'a' },
  };
  it('should call the service with the query params', async () => {
    service.getSubmissionUsers = jest.fn().mockReturnValue({ form: { id: '123' } });
    await controller.getSubmissionUsers(req, {}, jest.fn());

    expect(service.getSubmissionUsers).toBeCalledTimes(1);
    expect(service.getSubmissionUsers).toBeCalledWith(req.query);
  });
});

describe('setSubmissionUserPermissions', () => {
  const row = { userId: 'u', user: { email: 'stored@example.com' } };
  const submitter = { userId: 's', user: { email: 'submitter@example.com' } };
  let form;
  let req;
  let res;
  let next;

  beforeEach(() => {
    form = { id: '123', enableTeamMemberDraftShare: false };
    req = {
      query: { formSubmissionId: '1', userId: 'u' },
      body: { permissions: ['submission_read'] },
      currentUser: { me: 'I' },
      headers: { referer: 'a' },
    };
    res = { status: jest.fn().mockReturnThis(), json: jest.fn() };
    next = jest.fn();

    formService.read = jest.fn(async () => ({ form }));
    service.getSubmissionUsers = jest.fn().mockResolvedValue([]);
    service.modifySubmissionUser = jest.fn().mockResolvedValue([submitter, row]);
    service.isFormTeamMember = jest.fn().mockResolvedValue(false);
    tenantService.isUserInFormGroups = jest.fn().mockResolvedValue(null);
    emailService.submissionAssigned = jest.fn().mockResolvedValue({});
    emailService.submissionUnassigned = jest.fn().mockResolvedValue({});
  });

  it('should add the user and email their stored address', async () => {
    await controller.setSubmissionUserPermissions(req, res, next);

    expect(service.modifySubmissionUser).toBeCalledWith('1', 'u', ['submission_read'], req.currentUser);
    expect(tenantService.isUserInFormGroups).not.toBeCalled();
    expect(service.isFormTeamMember).not.toBeCalled();
    expect(emailService.submissionAssigned).toBeCalledTimes(1);
    expect(emailService.submissionAssigned).toBeCalledWith('123', { formSubmissionId: '1' }, 'stored@example.com', 'a');
    expect(emailService.submissionUnassigned).not.toBeCalled();
    expect(res.status).toBeCalledWith(200);
    expect(res.json).toBeCalledWith([submitter, row]);
  });

  it('should remove the user and email their stored address without a membership check', async () => {
    form.enableTeamMemberDraftShare = true;
    req.body.permissions = [];
    service.getSubmissionUsers.mockResolvedValue([row]);
    service.modifySubmissionUser.mockResolvedValue([submitter]);

    await controller.setSubmissionUserPermissions(req, res, next);

    expect(service.getSubmissionUsers).toBeCalledWith({ formSubmissionId: '1', userId: 'u' });
    expect(service.isFormTeamMember).not.toBeCalled();
    expect(emailService.submissionUnassigned).toBeCalledWith('123', { formSubmissionId: '1' }, 'stored@example.com', 'a');
    expect(emailService.submissionAssigned).not.toBeCalled();
    expect(res.status).toBeCalledWith(200);
  });

  it.each([
    ['was not on the draft', [], [submitter], []],
    ['has no stored address', [], [submitter, { userId: 'u', user: { email: null } }], ['submission_read']],
  ])('should send no email when the user %s', async (_name, before, after, permissions) => {
    req.body.permissions = permissions;
    service.getSubmissionUsers.mockResolvedValue(before);
    service.modifySubmissionUser.mockResolvedValue(after);

    await controller.setSubmissionUserPermissions(req, res, next);

    expect(emailService.submissionAssigned).not.toBeCalled();
    expect(emailService.submissionUnassigned).not.toBeCalled();
    expect(res.status).toBeCalledWith(200);
  });

  it.each([
    ['in the tenant groups', true, false, true],
    ['not in the tenant groups', false, true, false],
    ['on the form team', null, true, true],
    ['not on the form team', null, false, false],
  ])('should check by id that a new user is a form member: %s', async (_name, inGroups, onTeam, allowed) => {
    form.enableTeamMemberDraftShare = true;
    tenantService.isUserInFormGroups.mockResolvedValue(inGroups);
    service.isFormTeamMember.mockResolvedValue(onTeam);

    await controller.setSubmissionUserPermissions(req, res, next);

    expect(tenantService.isUserInFormGroups).toBeCalledWith(req, '123', { id: 'u' });
    if (inGroups === null) expect(service.isFormTeamMember).toBeCalledWith('123', { id: 'u' });
    expect(service.modifySubmissionUser).toBeCalledTimes(allowed ? 1 : 0);
    if (!allowed) expect(next).toBeCalledWith(expect.objectContaining({ status: 422 }));
  });

  it('should send no email when the change is refused', async () => {
    const error = new Error('refused');
    service.modifySubmissionUser.mockRejectedValue(error);

    await controller.setSubmissionUserPermissions(req, res, next);

    expect(next).toBeCalledWith(error);
    expect(emailService.submissionAssigned).not.toBeCalled();
    expect(res.status).not.toBeCalled();
  });
});

describe('getCurrentUserForms', () => {
  const req = {
    query: { formId: '1' },
    body: { permissions: [] },
    currentUser: {},
    headers: { referer: 'a' },
  };
  const res = {
    status: jest.fn().mockReturnThis(),
    json: jest.fn(),
  };
  const next = jest.fn();

  it('should call the service with currentUser, query and headers', async () => {
    service.getCurrentUserForms = jest.fn().mockResolvedValue([]);

    await controller.getCurrentUserForms(req, res, next);

    expect(service.getCurrentUserForms).toBeCalledTimes(1);
    expect(service.getCurrentUserForms).toBeCalledWith(req.currentUser, req.query, req.headers);
    expect(res.status).toBeCalledWith(200);
    expect(res.json).toBeCalledWith([]);
    expect(next).not.toBeCalled();
  });
});

describe('getFormUsers', () => {
  let res;
  let next;

  beforeEach(() => {
    res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn(),
    };
    next = jest.fn();
  });

  it('should use local service when current user has no tenantId', async () => {
    const req = {
      query: { formId: 'form-1' },
      currentUser: {},
    };
    const users = [{ userId: 'user-1' }];
    service.getFormTeam = jest.fn().mockResolvedValue(users);

    await controller.getFormUsers(req, res, next);

    expect(service.getFormTeam).toHaveBeenCalledWith(req.query);
    expect(tenantService.getTenantUsers).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith(users);
    expect(next).not.toHaveBeenCalled();
  });

  it('should use tenant users and map response when current user has tenantId', async () => {
    const req = {
      query: { formId: 'form-1' },
      currentUser: { tenantId: 'tenant-1' },
    };
    const tenantUsers = [
      {
        id: 'tenant-user-id',
        isDeleted: false,
        ssoUser: {
          ssoUserId: 'kc-1',
          idpType: 'idir',
          userName: 'idir\\john',
          displayName: 'John Doe',
          firstName: 'John',
          lastName: 'Doe',
          email: 'john@example.com',
        },
      },
    ];
    tenantService.getTenantUsers = jest.fn().mockResolvedValue(tenantUsers);
    userService.readByKeycloakId = jest.fn().mockResolvedValue({ id: 'db-user-id' });

    await controller.getFormUsers(req, res, next);

    expect(tenantService.getTenantUsers).toHaveBeenCalledWith(req);
    expect(userService.readByKeycloakId).toHaveBeenCalledWith('kc-1');
    expect(service.getFormUsers).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith([
      expect.objectContaining({
        userId: 'db-user-id',
        idpUserId: 'kc-1',
        username: 'idir\\john',
        fullName: 'John Doe',
        email: 'john@example.com',
        user_idpCode: 'idir',
        identityProviders: ['idir'],
        form_login_required: ['idir'],
        idps: ['idir'],
        active: true,
      }),
    ]);
    expect(next).not.toHaveBeenCalled();
  });

  it('should call next when tenant user lookup fails', async () => {
    const req = {
      query: { formId: 'form-1' },
      currentUser: { tenantId: 'tenant-1' },
    };
    const error = new Error('tenant fail');
    tenantService.getTenantUsers = jest.fn().mockRejectedValue(error);

    await controller.getFormUsers(req, res, next);

    expect(next).toHaveBeenCalledWith(error);
    expect(res.status).not.toHaveBeenCalled();
  });

  it('should use form tenant users when no currentUser tenantId but form is group-restricted', async () => {
    const req = {
      query: { formId: 'form-1' },
      currentUser: {},
      headers: { authorization: 'Bearer testtoken' },
    };
    const tenantUsers = [
      {
        id: 'tenant-user-id',
        isDeleted: false,
        ssoUser: {
          ssoUserId: 'kc-1',
          idpType: 'idir',
          userName: 'idir\\jane',
          displayName: 'Jane Smith',
          firstName: 'Jane',
          lastName: 'Smith',
          email: 'jane@example.com',
        },
      },
    ];
    tenantService.getUsersForForm = jest.fn().mockResolvedValue(tenantUsers);
    userService.readByKeycloakId = jest.fn().mockResolvedValue({ id: 'db-user-id' });

    await controller.getFormUsers(req, res, next);

    expect(tenantService.getUsersForForm).toHaveBeenCalledWith(req, 'form-1');
    expect(service.getFormUsers).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith([
      expect.objectContaining({
        userId: 'db-user-id',
        idpUserId: 'kc-1',
        email: 'jane@example.com',
        active: true,
      }),
    ]);
    expect(next).not.toHaveBeenCalled();
  });

  it('should fall back to local service when no tenantId and form is not group-restricted', async () => {
    const req = {
      query: { formId: 'form-1' },
      currentUser: {},
    };
    const users = [{ userId: 'user-2' }];
    tenantService.getUsersForForm = jest.fn().mockResolvedValue(null);
    service.getFormTeam = jest.fn().mockResolvedValue(users);

    await controller.getFormUsers(req, res, next);

    expect(tenantService.getUsersForForm).toHaveBeenCalledWith(req, 'form-1');
    expect(service.getFormTeam).toHaveBeenCalledWith(req.query);
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith(users);
    expect(next).not.toHaveBeenCalled();
  });
});

describe('controller.isUserPartOfFormTeams', () => {
  let req, res, next;

  beforeEach(() => {
    req = {
      query: {
        formId: '3d338420-b272-4b4b-8b08-756ed5b1576c',
        email: 'test@gg.com',
        roles: '*',
        active: true,
      },
    };

    res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn(),
    };

    next = jest.fn();

    // Default: form has no group assignments — fall through to CHEFS team check
    tenantService.isUserInFormGroups = jest.fn().mockResolvedValue(null);
    service.isFormTeamMember = jest.fn();
  });

  it('responds with 200 and the service result', async () => {
    service.isFormTeamMember.mockResolvedValue(true);

    await controller.isUserPartOfFormTeams(req, res, next);

    const target = { email: req.query.email };
    expect(tenantService.isUserInFormGroups).toHaveBeenCalledWith(req, req.query.formId, target);
    expect(service.isFormTeamMember).toHaveBeenCalledWith(req.query.formId, target);
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith(true);
    expect(next).not.toHaveBeenCalled();
  });

  it('responds with false for a repeated email', async () => {
    req.query = { formId: req.query.formId, email: ['a@example.com', 'b@example.com'], idps: '*', roles: 'owner' };

    await controller.isUserPartOfFormTeams(req, res, next);

    expect(tenantService.isUserInFormGroups).not.toHaveBeenCalled();
    expect(service.isFormTeamMember).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledWith(false);
  });

  it('responds with false when CHEFS team is empty', async () => {
    service.isFormTeamMember.mockResolvedValue(false);

    await controller.isUserPartOfFormTeams(req, res, next);

    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith(false);
    expect(next).not.toHaveBeenCalled();
  });

  it('returns true directly when isUserInFormGroups returns true (group-restricted form)', async () => {
    tenantService.isUserInFormGroups = jest.fn().mockResolvedValue(true);

    await controller.isUserPartOfFormTeams(req, res, next);

    expect(tenantService.isUserInFormGroups).toHaveBeenCalled();
    expect(service.isFormTeamMember).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith(true);
    expect(next).not.toHaveBeenCalled();
  });

  it('returns false directly when isUserInFormGroups returns false (group-restricted form, user not in group)', async () => {
    tenantService.isUserInFormGroups = jest.fn().mockResolvedValue(false);

    await controller.isUserPartOfFormTeams(req, res, next);

    expect(tenantService.isUserInFormGroups).toHaveBeenCalled();
    expect(service.isFormTeamMember).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith(false);
    expect(next).not.toHaveBeenCalled();
  });

  it('responds with false when formId or email is missing', async () => {
    req.query = { roles: '*' };

    await controller.isUserPartOfFormTeams(req, res, next);

    expect(tenantService.isUserInFormGroups).not.toHaveBeenCalled();
    expect(service.isFormTeamMember).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith(false);
  });

  it('calls next with error when isUserInFormGroups throws', async () => {
    tenantService.isUserInFormGroups = jest.fn().mockRejectedValue(new Error('CSTAR down'));

    await controller.isUserPartOfFormTeams(req, res, next);

    expect(next).toHaveBeenCalledWith(expect.any(Error));
    expect(res.status).not.toHaveBeenCalled();
  });

  it('calls next with error on service failure', async () => {
    const error = new Error('Oops');
    service.isFormTeamMember.mockRejectedValue(error);

    await controller.isUserPartOfFormTeams(req, res, next);

    expect(next).toHaveBeenCalledWith(error);
    expect(res.status).not.toHaveBeenCalled();
    expect(res.json).not.toHaveBeenCalled();
  });
});

describe('getCurrentUserTenants', () => {
  let req, res, next;

  beforeEach(() => {
    req = {
      currentUser: { idpUserId: 'user-123' },
      headers: { authorization: 'Bearer testtoken' },
    };
    res = {
      set: jest.fn(),
      status: jest.fn().mockReturnThis(),
      json: jest.fn(),
    };
    next = jest.fn();
  });

  it('should call tenantService.getCurrentUserTenants and return tenants', async () => {
    const tenants = [{ id: 't1', name: 'Tenant 1' }];
    tenantService.getCurrentUserTenants.mockResolvedValue(tenants);

    await controller.getCurrentUserTenants(req, res, next);

    expect(tenantService.getCurrentUserTenants).toHaveBeenCalledWith(req);
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith(tenants);
    expect(next).not.toHaveBeenCalled();
  });

  it('should set degraded header when tenant service degrades', async () => {
    const tenants = [{ id: 't1', name: 'Tenant 1' }];
    tenantService.getCurrentUserTenants.mockImplementation(async (request) => {
      request._tenantServiceDegraded = true;
      return tenants;
    });

    await controller.getCurrentUserTenants(req, res, next);

    expect(res.set).toHaveBeenCalledWith('X-Tenant-Service-Status', 'degraded');
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith(tenants);
  });

  it('should return empty array if no currentUser or idpUserId', async () => {
    req.currentUser = null;

    await controller.getCurrentUserTenants(req, res, next);

    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith([]);
    expect(tenantService.getCurrentUserTenants).not.toHaveBeenCalled();
    expect(next).not.toHaveBeenCalled();
  });

  it('should call next with error on failure', async () => {
    const error = new Error('fail');
    tenantService.getCurrentUserTenants.mockRejectedValue(error);

    await controller.getCurrentUserTenants(req, res, next);

    expect(next).toHaveBeenCalledWith(error);
    expect(res.status).not.toHaveBeenCalledWith(200);
  });
});

describe('getGroupsForCurrentTenant', () => {
  it('should return groups from tenantService', async () => {
    const req = { currentUser: { tenantId: 'tenant-1' } };
    const res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn(),
    };
    const next = jest.fn();
    const groups = [{ id: 'group-1' }];
    tenantService.getGroupsForCurrentTenant = jest.fn().mockResolvedValue(groups);

    await controller.getGroupsForCurrentTenant(req, res, next);

    expect(tenantService.getGroupsForCurrentTenant).toHaveBeenCalledWith(req);
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith(groups);
    expect(next).not.toHaveBeenCalled();
  });

  it('should forward errors to next', async () => {
    const req = { currentUser: { tenantId: 'tenant-1' } };
    const res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn(),
    };
    const next = jest.fn();
    const error = new Error('fail');
    tenantService.getGroupsForCurrentTenant = jest.fn().mockRejectedValue(error);

    await controller.getGroupsForCurrentTenant(req, res, next);

    expect(next).toHaveBeenCalledWith(error);
  });
});

describe('assignGroupsToForm', () => {
  it('should return 400 when groupIds is missing or invalid', async () => {
    const req = {
      params: { formId: 'form-1' },
      body: {},
    };
    const res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn(),
    };
    const next = jest.fn();

    await controller.assignGroupsToForm(req, res, next);

    expect(tenantService.assignGroupsToForm).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({ error: 'groupIds must be an array' });
  });

  it('should call tenantService.assignGroupsToForm and return success', async () => {
    const req = {
      params: { formId: 'form-1' },
      body: { groupIds: ['group-1', 'group-2'] },
    };
    const res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn(),
    };
    const next = jest.fn();
    tenantService.assignGroupsToForm = jest.fn().mockResolvedValue(true);

    await controller.assignGroupsToForm(req, res, next);

    expect(tenantService.assignGroupsToForm).toHaveBeenCalledWith(req, 'form-1', ['group-1', 'group-2']);
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({ success: true });
    expect(next).not.toHaveBeenCalled();
  });

  it('should forward errors to next', async () => {
    const req = {
      params: { formId: 'form-1' },
      body: { groupIds: ['group-1'] },
    };
    const res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn(),
    };
    const next = jest.fn();
    const error = new Error('assign fail');
    tenantService.assignGroupsToForm = jest.fn().mockRejectedValue(error);

    await controller.assignGroupsToForm(req, res, next);

    expect(next).toHaveBeenCalledWith(error);
  });
});

describe('getFormGroups', () => {
  it('should return form groups from tenantService', async () => {
    const req = { params: { formId: 'form-1' } };
    const res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn(),
    };
    const next = jest.fn();
    const groups = [{ id: 'group-1' }];
    tenantService.getFormGroups = jest.fn().mockResolvedValue(groups);

    await controller.getFormGroups(req, res, next);

    expect(tenantService.getFormGroups).toHaveBeenCalledWith(req, 'form-1');
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith(groups);
    expect(next).not.toHaveBeenCalled();
  });

  it('should forward errors to next', async () => {
    const req = { params: { formId: 'form-1' } };
    const res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn(),
    };
    const next = jest.fn();
    const error = new Error('group fail');
    tenantService.getFormGroups = jest.fn().mockRejectedValue(error);

    await controller.getFormGroups(req, res, next);

    expect(next).toHaveBeenCalledWith(error);
  });
});

describe('getMigrationTenantGroups', () => {
  const tenantId = '3f2b6c1e-8a4d-4c2b-9e7f-1a2b3c4d5e6f';
  let req, res, next;

  beforeEach(() => {
    req = { params: { formId: 'form-1' }, query: { tenantId }, currentUser: { idpUserId: 'u1' }, headers: {} };
    res = { status: jest.fn().mockReturnThis(), json: jest.fn().mockReturnThis() };
    next = jest.fn();
    FormTenant.query.mockReturnValue({
      where: jest.fn().mockReturnValue({ first: jest.fn().mockResolvedValue(null) }),
    });
  });

  it('reads cached group membership normally, and bypasses the cache on ?refresh=true', async () => {
    tenantService.getMigrationTenantGroups = jest.fn().mockResolvedValue({ groups: [] });

    await controller.getMigrationTenantGroups(req, res, next);
    expect(tenantService.getMigrationTenantGroups).toHaveBeenLastCalledWith(req, 'form-1', tenantId, { bypassCache: false });

    req.query.refresh = 'true';
    await controller.getMigrationTenantGroups(req, res, next);
    expect(tenantService.getMigrationTenantGroups).toHaveBeenLastCalledWith(req, 'form-1', tenantId, { bypassCache: true });
  });

  it('returns 401 SESSION_EXPIRED when CSTAR rejects the session, not a Form Admin error', async () => {
    tenantService.getMigrationTenantGroups = jest.fn().mockRejectedValue(Object.assign(new Error('Unauthorized'), { response: { status: 401 } }));

    await controller.getMigrationTenantGroups(req, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'SESSION_EXPIRED' }));
    expect(next).not.toHaveBeenCalled();
  });

  it('returns 502 CSTAR_UNAVAILABLE on a network error and 504 CSTAR_TIMEOUT on a timeout', async () => {
    tenantService.getMigrationTenantGroups = jest.fn().mockRejectedValue(Object.assign(new Error('refused'), { code: 'ECONNREFUSED' }));
    await controller.getMigrationTenantGroups(req, res, next);
    expect(res.status).toHaveBeenLastCalledWith(502);
    expect(res.json).toHaveBeenLastCalledWith(expect.objectContaining({ code: 'CSTAR_UNAVAILABLE' }));

    tenantService.getMigrationTenantGroups = jest.fn().mockRejectedValue(Object.assign(new Error('timeout'), { code: 'ECONNABORTED' }));
    await controller.getMigrationTenantGroups(req, res, next);
    expect(res.status).toHaveBeenLastCalledWith(504);
    expect(res.json).toHaveBeenLastCalledWith(expect.objectContaining({ code: 'CSTAR_TIMEOUT' }));
  });

  it('still answers 403 for TENANT_NOT_ELIGIBLE and passes unknown errors on', async () => {
    tenantService.getMigrationTenantGroups = jest.fn().mockRejectedValue(Object.assign(new Error('nope'), { code: 'TENANT_NOT_ELIGIBLE' }));
    await controller.getMigrationTenantGroups(req, res, next);
    expect(res.status).toHaveBeenLastCalledWith(403);

    const boom = new Error('boom');
    tenantService.getMigrationTenantGroups = jest.fn().mockRejectedValue(boom);
    await controller.getMigrationTenantGroups(req, res, next);
    expect(next).toHaveBeenCalledWith(boom);
  });
});

describe('getMigrationPreview', () => {
  let req, res, next;

  // sharedUsers may be a count (rows are synthesised) or explicit user rows.
  function mockKnexRaw(statsRow, sharedUsers) {
    const rows =
      typeof sharedUsers === 'number'
        ? Array.from({ length: sharedUsers }, (_, i) => ({
            id: `user-${i}`,
            email: `user${i}@example.com`,
            fullName: `User ${i}`,
            idpCode: 'idir',
          }))
        : sharedUsers || [];
    const raw = jest
      .fn()
      .mockResolvedValueOnce({ rows: [statsRow] }) // submissionStatsResult
      .mockResolvedValueOnce({ rows }); // shareUsersResult — distinct human users
    FormSubmissionUser.knex.mockReturnValue({ raw });
    return raw;
  }

  beforeEach(() => {
    req = {
      params: { formId: 'form-1' },
      query: {},
      currentUser: { idpUserId: 'user-1' },
    };
    res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn(),
    };
    next = jest.fn();
    // The page header needs the form's name, so the preview reads it alongside the counts.
    Form.query.mockReturnValue({
      findById: jest.fn().mockReturnValue({
        select: jest.fn().mockResolvedValue({ id: 'form-1', name: 'Test Form' }),
      }),
    });
  });

  it('reports an already-migrated form as a state, not an error', async () => {
    // Previously a 400, which the page rendered as a raw error — so revisiting the page
    // or pressing browser Back after migrating looked like a failure.
    FormTenant.query.mockReturnValue({
      where: jest.fn().mockReturnValue({
        first: jest.fn().mockResolvedValue({ id: 'existing-record', tenantId: 'tenant-1' }),
      }),
    });
    FormMigrationLog.query.mockReturnValue({
      where: jest.fn().mockReturnValue({
        orderBy: jest.fn().mockReturnValue({
          first: jest.fn().mockResolvedValue({ createdAt: '2026-09-20T10:00:00.000Z', createdBy: 'ABC@idir' }),
        }),
      }),
    });

    await controller.getMigrationPreview(req, res, next);

    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        alreadyMigrated: true,
        formName: 'Test Form',
        tenantId: 'tenant-1',
        migratedAt: '2026-09-20T10:00:00.000Z',
        migratedBy: 'ABC@idir',
      })
    );
    expect(next).not.toHaveBeenCalled();
  });

  it('still reports the migrated state when no audit row exists', async () => {
    FormTenant.query.mockReturnValue({
      where: jest.fn().mockReturnValue({
        first: jest.fn().mockResolvedValue({ id: 'existing-record', tenantId: 'tenant-1' }),
      }),
    });
    FormMigrationLog.query.mockReturnValue({
      where: jest.fn().mockReturnValue({
        orderBy: jest.fn().mockReturnValue({ first: jest.fn().mockResolvedValue(null) }),
      }),
    });

    await controller.getMigrationPreview(req, res, next);

    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json.mock.calls[0][0]).toMatchObject({ alreadyMigrated: true, migratedAt: null, migratedBy: null });
  });

  it('should return eligible tenants and impact with team and submission stats', async () => {
    FormTenant.query.mockReturnValue({
      where: jest.fn().mockReturnValue({ first: jest.fn().mockResolvedValue(null) }),
    });
    const eligibleTenants = [{ id: 'tenant-1', name: 'Tenant 1' }];
    const teamMembers = [{ email: 'a@a.com', fullName: 'Alice', roles: ['owner'], user_idpCode: 'idir' }];
    tenantService.getEligibleTenantsForMigration = jest.fn().mockResolvedValue(eligibleTenants);
    service.getFormUsers = jest.fn().mockResolvedValue(teamMembers);
    mockKnexRaw({ total: '5', drafts: '2' }, 3);

    await controller.getMigrationPreview(req, res, next);

    expect(tenantService.getEligibleTenantsForMigration).toHaveBeenCalledWith(req, { bypassCache: false });
    expect(service.getFormUsers).toHaveBeenCalledWith({ formId: 'form-1', roles: '*' });
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({
      formName: 'Test Form',
      eligibleTenants,
      impact: {
        team: [{ email: 'a@a.com', fullName: 'Alice', idpCode: 'idir', isBceid: false, isBceidBasic: false, roles: ['owner'] }],
        submissions: { total: 5, drafts: 2, withShareUsers: 3 },
        sharedUsers: [
          { id: 'user-0', email: 'user0@example.com', fullName: 'User 0', idpCode: 'idir' },
          { id: 'user-1', email: 'user1@example.com', fullName: 'User 1', idpCode: 'idir' },
          { id: 'user-2', email: 'user2@example.com', fullName: 'User 2', idpCode: 'idir' },
        ],
      },
    });
    expect(next).not.toHaveBeenCalled();
  });

  it('returns the form name so the page can identify which form is being migrated', async () => {
    FormTenant.query.mockReturnValue({
      where: jest.fn().mockReturnValue({ first: jest.fn().mockResolvedValue(null) }),
    });
    tenantService.getEligibleTenantsForMigration = jest.fn().mockResolvedValue([]);
    service.getFormUsers = jest.fn().mockResolvedValue([]);
    mockKnexRaw({ total: '0', drafts: '0' }, 0);

    await controller.getMigrationPreview(req, res, next);

    expect(res.json.mock.calls[0][0].formName).toBe('Test Form');
  });

  it('counts submitted submissions only — drafts are reported separately, not in the total', async () => {
    FormTenant.query.mockReturnValue({
      where: jest.fn().mockReturnValue({ first: jest.fn().mockResolvedValue(null) }),
    });
    tenantService.getEligibleTenantsForMigration = jest.fn().mockResolvedValue([]);
    service.getFormUsers = jest.fn().mockResolvedValue([]);
    const raw = mockKnexRaw({ total: '5', drafts: '2' }, 0);

    await controller.getMigrationPreview(req, res, next);

    // The SQL itself must exclude drafts from the total; a total that merely equals the
    // mocked value would still pass if the filter were dropped.
    const statsSql = raw.mock.calls[0][0].replace(/\s+/g, ' ');
    expect(statsSql).toContain('FILTER (WHERE s.has_status) AS total');
    expect(statsSql).toContain('FILTER (WHERE NOT s.has_status) AS drafts');
    expect(res.json.mock.calls[0][0].impact.submissions).toEqual({ total: 5, drafts: 2, withShareUsers: 0 });
  });

  it('counts REVISING submissions as submitted even though their draft flag is true', async () => {
    // QA case: 3 SUBMITTED + 2 COMPLETED + 2 REVISING = 7 submitted, plus 1 never-submitted
    // draft. Revising sets form_submission.draft = true, so the split must come from status
    // history; the draft flag would report 5 submitted and 3 drafts.
    FormTenant.query.mockReturnValue({
      where: jest.fn().mockReturnValue({ first: jest.fn().mockResolvedValue(null) }),
    });
    tenantService.getEligibleTenantsForMigration = jest.fn().mockResolvedValue([]);
    service.getFormUsers = jest.fn().mockResolvedValue([]);
    const raw = mockKnexRaw({ total: '7', drafts: '1' }, 2);

    await controller.getMigrationPreview(req, res, next);

    const statsSql = raw.mock.calls[0][0].replace(/\s+/g, ' ');
    expect(statsSql).toContain('form_submission_status');
    expect(statsSql).not.toContain('fs.draft');
    expect(statsSql).toContain('fs.deleted = false');
    expect(res.json.mock.calls[0][0].impact.submissions).toEqual({ total: 7, drafts: 1, withShareUsers: 2 });
  });

  describe('shared users — distinct real people, not drafts', () => {
    function arrange(sharedUsers, stats = { total: '0', drafts: '0' }) {
      FormTenant.query.mockReturnValue({
        where: jest.fn().mockReturnValue({ first: jest.fn().mockResolvedValue(null) }),
      });
      tenantService.getEligibleTenantsForMigration = jest.fn().mockResolvedValue([]);
      service.getFormUsers = jest.fn().mockResolvedValue([]);
      return mockKnexRaw(stats, sharedUsers);
    }

    it('counts distinct users, so one person sharing many drafts counts once', async () => {
      // The query GROUPs BY user, so the same person across several drafts is one row.
      const raw = arrange([{ id: 'u1', email: 'a@a.com', fullName: 'Ann', idpCode: 'idir' }]);

      await controller.getMigrationPreview(req, res, next);

      const sql = raw.mock.calls[1][0].replace(/\s+/g, ' ');
      expect(sql).toContain('GROUP BY hu.id');
      expect(sql).not.toContain('COUNT(DISTINCT fsu."formSubmissionId")');
      // The user table is joined once, by the shared helper — not again for the SELECT.
      expect(sql.match(/JOIN "user"/g)).toHaveLength(1);
      expect(res.json.mock.calls[0][0].impact.submissions.withShareUsers).toBe(1);
    });

    it('excludes service accounts: 2 real users + 1 system account reports 2', async () => {
      // The SQL restricts to identity providers a person can sign in as, so the service
      // account never reaches the controller. Assert the predicate is actually applied.
      const raw = arrange([
        { id: 'u1', email: 'a@a.com', fullName: 'Ann', idpCode: 'idir' },
        { id: 'u2', email: 'b@b.com', fullName: 'Bob', idpCode: 'bceid-business' },
      ]);

      await controller.getMigrationPreview(req, res, next);

      const sql = raw.mock.calls[1][0].replace(/\s+/g, ' ');
      expect(sql).toContain('hip.login = true');
      expect(sql).toContain('identity_provider hip');
      const { submissions, sharedUsers } = res.json.mock.calls[0][0].impact;
      expect(submissions.withShareUsers).toBe(2);
      expect(sharedUsers.map((u) => u.email)).toEqual(['a@a.com', 'b@b.com']);
    });

    it('excludes the creator of each submission, so a form with no sharing reports 0', async () => {
      // Every submitter gets form_submission_user rows for their own submission, which is
      // why an unshared form used to report its owner as a shared user. submission_create
      // is the creator marker form/service.js writes.
      const raw = arrange([]);

      await controller.getMigrationPreview(req, res, next);

      const sql = raw.mock.calls[1][0].replace(/\s+/g, ' ');
      expect(sql).toContain('NOT EXISTS');
      expect(sql).toContain('creator.permission = ?');
      expect(raw.mock.calls[1][1]).toContain('submission_create');
      expect(res.json.mock.calls[0][0].impact.submissions.withShareUsers).toBe(0);
    });

    it('a form shared only with system accounts reports 0 and an empty list', async () => {
      arrange([]);

      await controller.getMigrationPreview(req, res, next);

      const { submissions, sharedUsers } = res.json.mock.calls[0][0].impact;
      expect(submissions.withShareUsers).toBe(0);
      expect(sharedUsers).toEqual([]);
    });

    it('reports 0 for a form with no submissions at all', async () => {
      arrange([], { total: '0', drafts: '0' });

      await controller.getMigrationPreview(req, res, next);

      expect(res.json.mock.calls[0][0].impact.submissions).toEqual({ total: 0, drafts: 0, withShareUsers: 0 });
    });

    it('a drafts-only form reports 0 submitted but still lists the draft owners', async () => {
      arrange([{ id: 'u1', email: 'a@a.com', fullName: 'Ann', idpCode: 'idir' }], { total: '0', drafts: '3' });

      await controller.getMigrationPreview(req, res, next);

      const { submissions } = res.json.mock.calls[0][0].impact;
      expect(submissions.total).toBe(0);
      expect(submissions.drafts).toBe(3);
      expect(submissions.withShareUsers).toBe(1);
    });

    it('excludes deleted submissions from the shared-user list', async () => {
      const raw = arrange([]);

      await controller.getMigrationPreview(req, res, next);

      expect(raw.mock.calls[1][0].replace(/\s+/g, ' ')).toContain('fs.deleted = false');
    });

    it('count always equals the length of the list it is derived from', async () => {
      arrange([
        { id: 'u1', email: 'a@a.com', fullName: 'Ann', idpCode: 'idir' },
        { id: 'u2', email: 'b@b.com', fullName: 'Bob', idpCode: 'idir' },
        { id: 'u3', email: 'c@c.com', fullName: 'Cal', idpCode: 'idir' },
      ]);

      await controller.getMigrationPreview(req, res, next);

      const { submissions, sharedUsers } = res.json.mock.calls[0][0].impact;
      expect(submissions.withShareUsers).toBe(sharedUsers.length);
    });
  });

  it('bypasses the tenant cache when an explicit refresh is requested', async () => {
    req.query = { refresh: 'true' };
    FormTenant.query.mockReturnValue({
      where: jest.fn().mockReturnValue({ first: jest.fn().mockResolvedValue(null) }),
    });
    tenantService.getEligibleTenantsForMigration = jest.fn().mockResolvedValue([]);
    service.getFormUsers = jest.fn().mockResolvedValue([]);
    mockKnexRaw({ total: '0', drafts: '0' }, 0);

    await controller.getMigrationPreview(req, res, next);

    expect(tenantService.getEligibleTenantsForMigration).toHaveBeenCalledWith(req, { bypassCache: true });
  });

  it('should flag bceid-basic and bceid-business users as isBceid: true, but only bceid-basic as isBceidBasic: true', async () => {
    FormTenant.query.mockReturnValue({
      where: jest.fn().mockReturnValue({ first: jest.fn().mockResolvedValue(null) }),
    });
    tenantService.getEligibleTenantsForMigration = jest.fn().mockResolvedValue([]);
    service.getFormUsers = jest.fn().mockResolvedValue([
      { email: 'bceid@example.com', fullName: 'BCeID User', roles: ['form_submitter'], user_idpCode: 'bceid-basic' },
      { email: 'biz@example.com', fullName: 'Biz User', roles: ['form_submitter'], user_idpCode: 'bceid-business' },
      { email: 'idir@example.com', fullName: 'IDIR User', roles: ['owner'], user_idpCode: 'idir' },
    ]);
    mockKnexRaw({ total: '0', drafts: '0' }, 0);

    await controller.getMigrationPreview(req, res, next);

    const { team } = res.json.mock.calls[0][0].impact;
    expect(team.find((u) => u.email === 'bceid@example.com').isBceid).toBe(true);
    expect(team.find((u) => u.email === 'bceid@example.com').isBceidBasic).toBe(true);
    expect(team.find((u) => u.email === 'biz@example.com').isBceid).toBe(true);
    expect(team.find((u) => u.email === 'biz@example.com').isBceidBasic).toBe(false);
    expect(team.find((u) => u.email === 'idir@example.com').isBceid).toBe(false);
    expect(team.find((u) => u.email === 'idir@example.com').isBceidBasic).toBe(false);
  });

  it('should deduplicate users who appear multiple times with different roles', async () => {
    FormTenant.query.mockReturnValue({
      where: jest.fn().mockReturnValue({ first: jest.fn().mockResolvedValue(null) }),
    });
    tenantService.getEligibleTenantsForMigration = jest.fn().mockResolvedValue([]);
    // Same email appears twice (once per role) from user_form_access_vw
    service.getFormUsers = jest.fn().mockResolvedValue([
      { email: 'multi@gov.bc.ca', fullName: 'Multi Role', roles: ['owner'], user_idpCode: 'idir' },
      { email: 'multi@gov.bc.ca', fullName: 'Multi Role', roles: ['team_manager'], user_idpCode: 'idir' },
    ]);
    mockKnexRaw({ total: '0', drafts: '0' }, 0);

    await controller.getMigrationPreview(req, res, next);

    const { team } = res.json.mock.calls[0][0].impact;
    expect(team).toHaveLength(1);
    expect(team[0].roles).toEqual(expect.arrayContaining(['owner', 'team_manager']));
  });

  it('asks the access view for explicit team members only, instead of every CHEFS user', async () => {
    // user_form_access returns a row for every user (roles = {}) unless filtered; roles '*'
    // makes the query keep only users with at least one role on this form, the same filter
    // Team Management uses. System/service users with no role never reach the controller.
    FormTenant.query.mockReturnValue({
      where: jest.fn().mockReturnValue({ first: jest.fn().mockResolvedValue(null) }),
    });
    tenantService.getEligibleTenantsForMigration = jest.fn().mockResolvedValue([]);
    service.getFormUsers = jest.fn().mockResolvedValue([{ email: 'real@gov.bc.ca', fullName: 'Real User', roles: ['owner'], user_idpCode: 'idir' }]);
    mockKnexRaw({ total: '0', drafts: '0' }, 0);

    await controller.getMigrationPreview(req, res, next);

    expect(service.getFormUsers).toHaveBeenCalledWith(expect.objectContaining({ formId: 'form-1', roles: '*' }));
    const { team } = res.json.mock.calls[0][0].impact;
    expect(team.map((m) => m.email)).toEqual(['real@gov.bc.ca']);
  });

  it('should default submission counts to 0 when rows are missing', async () => {
    FormTenant.query.mockReturnValue({
      where: jest.fn().mockReturnValue({ first: jest.fn().mockResolvedValue(null) }),
    });
    tenantService.getEligibleTenantsForMigration = jest.fn().mockResolvedValue([]);
    service.getFormUsers = jest.fn().mockResolvedValue([]);
    const raw = jest.fn().mockResolvedValue({ rows: [] });
    FormSubmissionUser.knex.mockReturnValue({ raw });

    await controller.getMigrationPreview(req, res, next);

    const { submissions } = res.json.mock.calls[0][0].impact;
    expect(submissions.total).toBe(0);
    expect(submissions.drafts).toBe(0);
    expect(submissions.withShareUsers).toBe(0);
  });

  it('should call next on unexpected error', async () => {
    const error = new Error('DB failure');
    FormTenant.query.mockReturnValue({
      where: jest.fn().mockReturnValue({
        first: jest.fn().mockRejectedValue(error),
      }),
    });

    await controller.getMigrationPreview(req, res, next);

    expect(next).toHaveBeenCalledWith(error);
    expect(res.status).not.toHaveBeenCalled();
  });
});

describe('migrateForm', () => {
  let req, res, next;
  // Must be a real UUID: the endpoint now rejects malformed tenant ids with a 400
  // instead of letting TenantService throw a 500 deep in the call stack.
  const TENANT_UUID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

  beforeEach(() => {
    req = {
      params: { formId: 'form-1' },
      body: { tenantId: TENANT_UUID },
      currentUser: { idpUserId: 'user-1' },
    };
    res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn(),
    };
    next = jest.fn();
  });

  it('should return 400 when tenantId is missing', async () => {
    req.body = {};

    await controller.migrateForm(req, res, next);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({ detail: 'tenantId is required.' });
    expect(tenantService.migrateFormToTenant).not.toHaveBeenCalled();
  });

  it('should call migrateFormToTenant and return 200 on success', async () => {
    tenantService.migrateFormToTenant = jest.fn().mockResolvedValue(undefined);

    await controller.migrateForm(req, res, next);

    expect(tenantService.migrateFormToTenant).toHaveBeenCalledWith(req, 'form-1', TENANT_UUID, null);
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({ message: 'Form migrated successfully.' });
    expect(next).not.toHaveBeenCalled();
  });

  it('should return 400 for ALREADY_MIGRATED error code', async () => {
    const err = Object.assign(new Error('already migrated'), { code: 'ALREADY_MIGRATED' });
    tenantService.migrateFormToTenant = jest.fn().mockRejectedValue(err);

    await controller.migrateForm(req, res, next);

    expect(res.status).toHaveBeenCalledWith(400);
    // The code travels with the detail so the page can switch to the already-migrated
    // view (e.g. the form was migrated in another tab) instead of printing the text.
    expect(res.json).toHaveBeenCalledWith({ detail: 'Form is already migrated to a tenant.', code: 'ALREADY_MIGRATED' });
    expect(next).not.toHaveBeenCalled();
  });

  it('rejects a non-UUID tenantId with 400 rather than a 500 from deep in the service', async () => {
    req.body.tenantId = 'not-a-uuid';

    await controller.migrateForm(req, res, next);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json.mock.calls[0][0].detail).toMatch(/not a valid identifier/);
    expect(tenantService.migrateFormToTenant).not.toHaveBeenCalled();
  });

  it('rejects an empty groupIds array instead of silently assigning every form_admin group', async () => {
    // The UI requires an explicit form_admin group; the API quietly substituting all of
    // them granted access the caller never asked for.
    req.body.groupIds = [];

    await controller.migrateForm(req, res, next);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json.mock.calls[0][0]).toMatchObject({ code: 'INVALID_GROUP' });
    expect(tenantService.migrateFormToTenant).not.toHaveBeenCalled();
  });

  it('returns 400 with INVALID_GROUP when the service rejects the group list', async () => {
    const err = Object.assign(new Error('One or more groups do not belong to the selected tenant.'), { code: 'INVALID_GROUP' });
    tenantService.migrateFormToTenant = jest.fn().mockRejectedValue(err);

    await controller.migrateForm(req, res, next);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({ detail: 'One or more selected groups are not valid for this tenant.', code: 'INVALID_GROUP' });
  });

  it('answers 400 for a TenantService argument error without leaking the internal prefix', async () => {
    tenantService.migrateFormToTenant = jest.fn().mockRejectedValue(new TypeError('TenantService: invalid tenantId'));

    await controller.migrateForm(req, res, next);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json.mock.calls[0][0].detail).not.toMatch(/TenantService/);
    expect(next).not.toHaveBeenCalled();
  });

  it.each([
    ['FORM_ADMIN_GROUP_REQUIRED', 'At least one assigned group must have the Form Admin role.'],
    ['INVALID_GROUP', 'One or more selected groups are not valid for this tenant.'],
  ])('should return 400 for %s with a fixed user-facing detail, never the service message', async (code, detail) => {
    const err = Object.assign(new Error('TenantService: internal wording that must not reach the user'), { code });
    tenantService.migrateFormToTenant = jest.fn().mockRejectedValue(err);

    await controller.migrateForm(req, res, next);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({ detail, code });
    expect(next).not.toHaveBeenCalled();
  });

  it('should return 401 with SESSION_EXPIRED code when CSTAR returns 401', async () => {
    const err = Object.assign(new Error('Request failed with status code 401'), { response: { status: 401 } });
    tenantService.migrateFormToTenant = jest.fn().mockRejectedValue(err);

    await controller.migrateForm(req, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith({ detail: 'Your session has expired. Please refresh the page and try again.', code: 'SESSION_EXPIRED' });
    expect(next).not.toHaveBeenCalled();
  });

  it('should return 403 with CSTAR_FORBIDDEN code when CSTAR returns 403', async () => {
    const err = Object.assign(new Error('Request failed with status code 403'), { response: { status: 403 } });
    tenantService.migrateFormToTenant = jest.fn().mockRejectedValue(err);

    await controller.migrateForm(req, res, next);

    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json).toHaveBeenCalledWith({ detail: 'Insufficient permissions in CSTAR.', code: 'CSTAR_FORBIDDEN' });
    expect(next).not.toHaveBeenCalled();
  });

  it('should return 504 (not 503, which trips the global outage overlay) with CSTAR_TIMEOUT code when the CSTAR call times out', async () => {
    const err = Object.assign(new Error('timeout of 15000ms exceeded'), { code: 'ECONNABORTED' });
    tenantService.migrateFormToTenant = jest.fn().mockRejectedValue(err);

    await controller.migrateForm(req, res, next);

    expect(res.status).toHaveBeenCalledWith(504);
    expect(res.json).toHaveBeenCalledWith({ detail: 'The tenant service is taking too long to respond. Please try again in a moment.', code: 'CSTAR_TIMEOUT' });
    expect(next).not.toHaveBeenCalled();
  });

  it.each(['ECONNREFUSED', 'ECONNRESET', 'ENOTFOUND', 'ETIMEDOUT'])('should return 502 with CSTAR_UNAVAILABLE code on %s network error', async (code) => {
    const err = Object.assign(new Error('connect failed'), { code });
    tenantService.migrateFormToTenant = jest.fn().mockRejectedValue(err);

    await controller.migrateForm(req, res, next);

    expect(res.status).toHaveBeenCalledWith(502);
    expect(res.json).toHaveBeenCalledWith({ detail: 'The tenant service is currently unavailable. Please try again in a moment.', code: 'CSTAR_UNAVAILABLE' });
    expect(next).not.toHaveBeenCalled();
  });

  it.each([500, 502, 503, 504])('should return 502 with CSTAR_UNAVAILABLE code when CSTAR responds with %i', async (status) => {
    const err = Object.assign(new Error('CSTAR error'), { response: { status } });
    tenantService.migrateFormToTenant = jest.fn().mockRejectedValue(err);

    await controller.migrateForm(req, res, next);

    expect(res.status).toHaveBeenCalledWith(502);
    expect(res.json).toHaveBeenCalledWith({ detail: 'The tenant service is currently unavailable. Please try again in a moment.', code: 'CSTAR_UNAVAILABLE' });
    expect(next).not.toHaveBeenCalled();
  });

  it('should call next for unknown errors', async () => {
    const err = new Error('unexpected DB error');
    tenantService.migrateFormToTenant = jest.fn().mockRejectedValue(err);

    await controller.migrateForm(req, res, next);

    expect(next).toHaveBeenCalledWith(err);
    expect(res.status).not.toHaveBeenCalled();
  });
});
