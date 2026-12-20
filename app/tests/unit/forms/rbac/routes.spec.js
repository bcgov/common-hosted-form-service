const request = require('supertest');
const config = require('config');

const { expressHelper } = require('../../../common/helper');

const jwtService = require('../../../../src/components/jwtService');
const userAccess = require('../../../../src/forms/auth/middleware/userAccess');
const controller = require('../../../../src/forms/rbac/controller');

//
// Mock out all the middleware - we're testing that the routes are set up
// correctly, not the functionality of the middleware.
//

const mockJwtServiceProtect = jest.fn((_req, _res, next) => {
  next();
});
jwtService.protect = jest.fn(() => {
  return mockJwtServiceProtect;
});

const hasFormPermissionsMock = jest.fn((_req, _res, next) => {
  next();
});
const hasFormRolesMock = jest.fn((_req, _res, next) => {
  next();
});
const hasSubmissionPermissionsMock = jest.fn((_req, _res, next) => {
  next();
});
userAccess.currentUser = jest.fn((_req, _res, next) => {
  next();
});
userAccess.filterMultipleSubmissions = jest.fn((_req, _res, next) => {
  next();
});
userAccess.hasFormPermissions = jest.fn(() => {
  return hasFormPermissionsMock;
});
userAccess.hasFormRoles = jest.fn(() => {
  return hasFormRolesMock;
});
userAccess.hasRoleDeletePermissions = jest.fn((_req, _res, next) => {
  next();
});
userAccess.hasRoleModifyPermissions = jest.fn((_req, _res, next) => {
  next();
});
userAccess.hasSubmissionPermissions = jest.fn(() => {
  return hasSubmissionPermissionsMock;
});

//
// Create the router and a simple Express server.
//

const router = require('../../../../src/forms/rbac/routes');
const formRoles = userAccess.hasFormRoles.mock.calls.map(([roles]) => roles);
const formPermissions = userAccess.hasFormPermissions.mock.calls.map(([permissions]) => permissions);
const basePath = '/rbac';
const app = expressHelper(basePath, router);
const appRequest = request(app);

beforeEach(() => {
  jest.spyOn(config, 'get').mockImplementation((key) => {
    if (key === 'cstar.tenantFeatureEnabled') return true;
    return undefined;
  });
});

afterEach(() => {
  jest.clearAllMocks();
});

describe(`${basePath}/current`, () => {
  const path = `${basePath}/current`;

  it('should have correct middleware for GET', async () => {
    controller.getCurrentUser = jest.fn((_req, res) => {
      res.sendStatus(200);
    });

    await appRequest.get(path);

    expect(controller.getCurrentUser).toBeCalledTimes(1);
    expect(hasFormPermissionsMock).toBeCalledTimes(0);
    expect(hasFormRolesMock).toBeCalledTimes(0);
    expect(hasSubmissionPermissionsMock).toBeCalledTimes(0);
    expect(mockJwtServiceProtect).toBeCalledTimes(1);
    expect(userAccess.currentUser).toBeCalledTimes(1);
    expect(userAccess.hasRoleDeletePermissions).toBeCalledTimes(0);
    expect(userAccess.hasRoleModifyPermissions).toBeCalledTimes(0);
  });
});

describe(`${basePath}/current/forms`, () => {
  const path = `${basePath}/current/forms`;

  it('should have correct middleware for GET', async () => {
    controller.getCurrentUserForms = jest.fn((_req, res) => {
      res.sendStatus(200);
    });

    await appRequest.get(path);

    expect(controller.getCurrentUserForms).toBeCalledTimes(1);
    expect(hasFormPermissionsMock).toBeCalledTimes(0);
    expect(hasFormRolesMock).toBeCalledTimes(0);
    expect(hasSubmissionPermissionsMock).toBeCalledTimes(0);
    expect(mockJwtServiceProtect).toBeCalledTimes(1);
    expect(userAccess.currentUser).toBeCalledTimes(1);
    expect(userAccess.hasRoleDeletePermissions).toBeCalledTimes(0);
    expect(userAccess.hasRoleModifyPermissions).toBeCalledTimes(0);
  });
});

describe(`${basePath}/current/submissions`, () => {
  const path = `${basePath}/current/submissions`;

  it('should have correct middleware for GET', async () => {
    controller.getCurrentUserSubmissions = jest.fn((_req, res) => {
      res.sendStatus(200);
    });

    await appRequest.get(path);

    expect(controller.getCurrentUserSubmissions).toBeCalledTimes(1);
    expect(hasFormPermissionsMock).toBeCalledTimes(0);
    expect(hasFormRolesMock).toBeCalledTimes(0);
    expect(hasSubmissionPermissionsMock).toBeCalledTimes(0);
    expect(mockJwtServiceProtect).toBeCalledTimes(1);
    expect(userAccess.currentUser).toBeCalledTimes(1);
    expect(userAccess.hasRoleDeletePermissions).toBeCalledTimes(0);
    expect(userAccess.hasRoleModifyPermissions).toBeCalledTimes(0);
  });
});

it('limits each change of form roles to owners and team managers', () => {
  expect(formRoles).toEqual(new Array(3).fill(['owner', 'team_manager']));
});

it('needs the team permissions to read or change form roles', () => {
  expect(formPermissions.slice(0, 5)).toEqual([['team_read'], ['team_update'], ['team_update'], ['team_update'], ['form_read']]);
});

describe(`${basePath}/forms`, () => {
  const path = `${basePath}/forms`;

  it('should have correct middleware for GET', async () => {
    controller.getFormUsers = jest.fn((_req, res) => {
      res.sendStatus(200);
    });

    await appRequest.get(path);

    expect(controller.getFormUsers).toBeCalledTimes(1);
    expect(hasFormPermissionsMock).toBeCalledTimes(1);
    expect(hasFormRolesMock).toBeCalledTimes(0);
    expect(hasSubmissionPermissionsMock).toBeCalledTimes(0);
    expect(mockJwtServiceProtect).toBeCalledTimes(0);
    expect(userAccess.currentUser).toBeCalledTimes(1);
    expect(userAccess.hasRoleDeletePermissions).toBeCalledTimes(0);
    expect(userAccess.hasRoleModifyPermissions).toBeCalledTimes(0);
  });

  it('should have correct middleware for PUT', async () => {
    controller.setUserForms = jest.fn((_req, res) => {
      res.sendStatus(200);
    });

    await appRequest.put(path);

    expect(controller.setUserForms).toBeCalledTimes(1);
    expect(hasFormPermissionsMock).toBeCalledTimes(1);
    expect(hasFormRolesMock).toBeCalledTimes(1);
    expect(hasSubmissionPermissionsMock).toBeCalledTimes(0);
    expect(mockJwtServiceProtect).toBeCalledTimes(0);
    expect(userAccess.currentUser).toBeCalledTimes(1);
    expect(userAccess.hasRoleDeletePermissions).toBeCalledTimes(0);
    expect(userAccess.hasRoleModifyPermissions).toBeCalledTimes(1);
  });
});

describe(`${basePath}/idps`, () => {
  const path = `${basePath}/idps`;

  it('should have correct middleware for GET', async () => {
    controller.getIdentityProviders = jest.fn((_req, res) => {
      res.sendStatus(200);
    });

    await appRequest.get(path);

    expect(controller.getIdentityProviders).toBeCalledTimes(1);
    expect(hasFormPermissionsMock).toBeCalledTimes(0);
    expect(hasFormRolesMock).toBeCalledTimes(0);
    expect(hasSubmissionPermissionsMock).toBeCalledTimes(0);
    expect(mockJwtServiceProtect).toBeCalledTimes(0);
    expect(userAccess.currentUser).toBeCalledTimes(0);
    expect(userAccess.hasRoleDeletePermissions).toBeCalledTimes(0);
    expect(userAccess.hasRoleModifyPermissions).toBeCalledTimes(0);
  });
});

describe(`${basePath}/submissions`, () => {
  const path = `${basePath}/submissions`;

  it('should have correct middleware for GET', async () => {
    controller.getSubmissionUsers = jest.fn((_req, res) => {
      res.sendStatus(200);
    });

    await appRequest.get(path);

    expect(controller.getSubmissionUsers).toBeCalledTimes(1);
    expect(hasFormPermissionsMock).toBeCalledTimes(0);
    expect(hasFormRolesMock).toBeCalledTimes(0);
    expect(hasSubmissionPermissionsMock).toBeCalledTimes(1);
    expect(mockJwtServiceProtect).toBeCalledTimes(0);
    expect(userAccess.currentUser).toBeCalledTimes(1);
    expect(userAccess.hasRoleDeletePermissions).toBeCalledTimes(0);
    expect(userAccess.hasRoleModifyPermissions).toBeCalledTimes(0);
  });

  it('should have correct middleware for PUT', async () => {
    controller.setSubmissionUserPermissions = jest.fn((_req, res) => {
      res.sendStatus(200);
    });

    await appRequest.put(path);

    expect(controller.setSubmissionUserPermissions).toBeCalledTimes(1);
    expect(hasFormPermissionsMock).toBeCalledTimes(0);
    expect(hasFormRolesMock).toBeCalledTimes(0);
    expect(hasSubmissionPermissionsMock).toBeCalledTimes(1);
    expect(mockJwtServiceProtect).toBeCalledTimes(0);
    expect(userAccess.currentUser).toBeCalledTimes(1);
    expect(userAccess.hasRoleDeletePermissions).toBeCalledTimes(0);
    expect(userAccess.hasRoleModifyPermissions).toBeCalledTimes(0);
  });
});

describe(`${basePath}/users`, () => {
  const path = `${basePath}/users`;

  it('should have correct middleware for DELETE', async () => {
    controller.removeMultiUsers = jest.fn((_req, res) => {
      res.sendStatus(200);
    });

    await appRequest.delete(path);

    expect(controller.removeMultiUsers).toBeCalledTimes(1);
    expect(hasFormPermissionsMock).toBeCalledTimes(1);
    expect(hasFormRolesMock).toBeCalledTimes(1);
    expect(hasSubmissionPermissionsMock).toBeCalledTimes(0);
    expect(mockJwtServiceProtect).toBeCalledTimes(0);
    expect(userAccess.currentUser).toBeCalledTimes(1);
    expect(userAccess.hasRoleDeletePermissions).toBeCalledTimes(1);
    expect(userAccess.hasRoleModifyPermissions).toBeCalledTimes(0);
  });

  it('should have correct middleware for GET', async () => {
    controller.getUserForms = jest.fn((_req, res) => {
      res.sendStatus(200);
    });

    await appRequest.get(path);

    expect(controller.getUserForms).toBeCalledTimes(1);
    expect(hasFormPermissionsMock).toBeCalledTimes(0);
    expect(hasFormRolesMock).toBeCalledTimes(0);
    expect(hasSubmissionPermissionsMock).toBeCalledTimes(0);
    expect(mockJwtServiceProtect).toBeCalledTimes(1);
    expect(userAccess.currentUser).toBeCalledTimes(1);
    expect(userAccess.hasRoleDeletePermissions).toBeCalledTimes(0);
    expect(userAccess.hasRoleModifyPermissions).toBeCalledTimes(0);
  });

  it('should have correct middleware for PUT', async () => {
    controller.setUserForms = jest.fn((_req, res) => {
      res.sendStatus(200);
    });

    await appRequest.put(path);

    expect(controller.setUserForms).toBeCalledTimes(1);
    expect(hasFormPermissionsMock).toBeCalledTimes(1);
    expect(hasFormRolesMock).toBeCalledTimes(1);
    expect(hasSubmissionPermissionsMock).toBeCalledTimes(0);
    expect(mockJwtServiceProtect).toBeCalledTimes(0);
    expect(userAccess.currentUser).toBeCalledTimes(1);
    expect(userAccess.hasRoleDeletePermissions).toBeCalledTimes(0);
    expect(userAccess.hasRoleModifyPermissions).toBeCalledTimes(1);
  });
});

describe(`${basePath}/form/user`, () => {
  const path = `${basePath}/form/user`;

  it('should have correct middleware for GET - isUserPartOfFormTeams', async () => {
    controller.isUserPartOfFormTeams = jest.fn((_req, res) => {
      res.sendStatus(200);
    });

    await appRequest.get(path);

    expect(controller.isUserPartOfFormTeams).toBeCalledTimes(1);
    expect(hasFormPermissionsMock).toBeCalledTimes(1);
    expect(hasFormRolesMock).toBeCalledTimes(0);
    expect(hasSubmissionPermissionsMock).toBeCalledTimes(0);
    expect(mockJwtServiceProtect).toBeCalledTimes(0);
  });
});

describe('/rbac/current/tenants', () => {
  const path = '/rbac/current/tenants';

  it('should have correct middleware for GET', async () => {
    controller.getCurrentUserTenants = jest.fn((_req, res) => {
      res.sendStatus(200);
    });

    await appRequest.get(path);

    expect(controller.getCurrentUserTenants).toBeCalledTimes(1);
    expect(hasFormPermissionsMock).toBeCalledTimes(0);
    expect(hasFormRolesMock).toBeCalledTimes(0);
    expect(hasSubmissionPermissionsMock).toBeCalledTimes(0);
    expect(mockJwtServiceProtect).toBeCalledTimes(1);
    expect(userAccess.currentUser).toBeCalledTimes(1);
    expect(userAccess.hasRoleDeletePermissions).toBeCalledTimes(0);
    expect(userAccess.hasRoleModifyPermissions).toBeCalledTimes(0);
  });
});

describe('/rbac/current/groups', () => {
  const path = '/rbac/current/groups';

  it('should have correct middleware for GET', async () => {
    controller.getGroupsForCurrentTenant = jest.fn((_req, res) => {
      res.sendStatus(200);
    });

    await appRequest.get(path);

    expect(controller.getGroupsForCurrentTenant).toBeCalledTimes(1);
    expect(hasFormPermissionsMock).toBeCalledTimes(0);
    expect(hasFormRolesMock).toBeCalledTimes(0);
    expect(hasSubmissionPermissionsMock).toBeCalledTimes(0);
    expect(mockJwtServiceProtect).toBeCalledTimes(1);
    expect(userAccess.currentUser).toBeCalledTimes(1);
    expect(userAccess.hasRoleDeletePermissions).toBeCalledTimes(0);
    expect(userAccess.hasRoleModifyPermissions).toBeCalledTimes(0);
  });
});

describe('/rbac/forms/:formId/groups', () => {
  const path = '/rbac/forms/form-1/groups';

  it('should have correct middleware for GET', async () => {
    controller.getFormGroups = jest.fn((_req, res) => {
      res.sendStatus(200);
    });

    await appRequest.get(path);

    expect(controller.getFormGroups).toBeCalledTimes(1);
    expect(hasFormPermissionsMock).toBeCalledTimes(0);
    expect(hasFormRolesMock).toBeCalledTimes(0);
    expect(hasSubmissionPermissionsMock).toBeCalledTimes(0);
    expect(mockJwtServiceProtect).toBeCalledTimes(1);
    expect(userAccess.currentUser).toBeCalledTimes(1);
    expect(userAccess.hasRoleDeletePermissions).toBeCalledTimes(0);
    expect(userAccess.hasRoleModifyPermissions).toBeCalledTimes(0);
  });

  it('should have correct middleware for PUT', async () => {
    controller.assignGroupsToForm = jest.fn((_req, res) => {
      res.sendStatus(200);
    });

    await appRequest.put(path);

    expect(controller.assignGroupsToForm).toBeCalledTimes(1);
    expect(hasFormPermissionsMock).toBeCalledTimes(0);
    expect(hasFormRolesMock).toBeCalledTimes(0);
    expect(hasSubmissionPermissionsMock).toBeCalledTimes(0);
    expect(mockJwtServiceProtect).toBeCalledTimes(1);
    expect(userAccess.currentUser).toBeCalledTimes(1);
    expect(userAccess.hasRoleDeletePermissions).toBeCalledTimes(0);
    expect(userAccess.hasRoleModifyPermissions).toBeCalledTimes(0);
  });
});
