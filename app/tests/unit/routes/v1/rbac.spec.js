const request = require('supertest');
const Problem = require('api-problem');
const config = require('config');

const { expressHelper } = require('../../../common/helper');

//
// mock middleware
//
const jwtService = require('../../../../src/components/jwtService');

//
// test assumes that caller has appropriate token, we are not testing middleware here...
//
jwtService.protect = jest.fn(() => {
  return jest.fn((_req, _res, next) => {
    next();
  });
});

const userAccess = require('../../../../src/forms/auth/middleware/userAccess');
userAccess.currentUser = jest.fn((_req, _res, next) => {
  next();
});
userAccess.hasFormPermissions = jest.fn(() => {
  return jest.fn((_req, _res, next) => {
    next();
  });
});
userAccess.hasFormRoles = jest.fn(() => {
  return jest.fn((_req, _res, next) => {
    next();
  });
});
userAccess.hasRoleDeletePermissions = jest.fn((_req, _res, next) => {
  next();
});
userAccess.hasRoleModifyPermissions = jest.fn((_req, _res, next) => {
  next();
});
userAccess.hasSubmissionPermissions = jest.fn(() => {
  return jest.fn((_req, _res, next) => {
    next();
  });
});

//
// we will mock the underlying data service calls...
//
const service = require('../../../../src/forms/rbac/service');
const tenantService = require('../../../../src/components/tenantService');

const emailService = require('../../../../src/forms/email/emailService');
const submissionService = require('../../../../src/forms/submission/service');

//
// mocks are in place, create the router
//
const router = require('../../../../src/forms/rbac/routes');

// Simple Express Server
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

  describe('GET', () => {
    it('should return 200', async () => {
      // mock a success return value...
      service.getCurrentUser = jest.fn().mockReturnValue({});

      const response = await appRequest.get(path);

      expect(response.statusCode).toBe(200);
      expect(response.body).toBeTruthy();
    });

    it('should handle 401', async () => {
      // mock an authentication/permission issue...
      service.getCurrentUser = jest.fn(() => {
        throw new Problem(401);
      });

      const response = await appRequest.get(path);

      expect(response.statusCode).toBe(401);
      expect(response.body).toBeTruthy();
    });

    it('should handle 500', async () => {
      // mock an unexpected error...
      service.getCurrentUser = jest.fn(() => {
        throw new Error();
      });

      const response = await appRequest.get(path);

      expect(response.statusCode).toBe(500);
      expect(response.body).toBeTruthy();
    });
  });
});

describe(`${basePath}/current/submissions`, () => {
  const path = `${basePath}/current/submissions`;

  describe('GET', () => {
    it('should return 200', async () => {
      // mock a success return value...
      service.getCurrentUserSubmissions = jest.fn().mockReturnValue({});

      const response = await appRequest.get(path);

      expect(response.statusCode).toBe(200);
      expect(response.body).toBeTruthy();
    });

    it('should handle 401', async () => {
      // mock an authentication/permission issue...
      service.getCurrentUserSubmissions = jest.fn(() => {
        throw new Problem(401);
      });

      const response = await appRequest.get(path);

      expect(response.statusCode).toBe(401);
      expect(response.body).toBeTruthy();
    });

    it('should handle 500', async () => {
      // mock an unexpected error...
      service.getCurrentUserSubmissions = jest.fn(() => {
        throw new Error();
      });

      const response = await appRequest.get(path);

      expect(response.statusCode).toBe(500);
      expect(response.body).toBeTruthy();
    });
  });
});

describe(`${basePath}/idps`, () => {
  const path = `${basePath}/idps`;

  describe('GET', () => {
    it('should return 200', async () => {
      // mock a success return value...
      service.getIdentityProviders = jest.fn().mockReturnValue([]);

      const response = await appRequest.get(path);

      expect(response.statusCode).toBe(200);
      expect(response.body).toBeTruthy();
    });

    it('should handle 401', async () => {
      // mock an authentication/permission issue...
      service.getIdentityProviders = jest.fn(() => {
        throw new Problem(401);
      });

      const response = await appRequest.get(path);

      expect(response.statusCode).toBe(401);
      expect(response.body).toBeTruthy();
    });

    it('should handle 500', async () => {
      // mock an unexpected error...
      service.getIdentityProviders = jest.fn(() => {
        throw new Error();
      });

      const response = await appRequest.get(path);

      expect(response.statusCode).toBe(500);
      expect(response.body).toBeTruthy();
    });
  });
});

describe(`${basePath}/forms`, () => {
  const path = `${basePath}/forms`;

  describe('GET', () => {
    it('should return 200', async () => {
      // mock a success return value...
      service.getFormTeam = jest.fn().mockReturnValue([]);

      const response = await appRequest.get(path);

      expect(response.statusCode).toBe(200);
      expect(response.body).toBeTruthy();
    });

    it('should handle 401', async () => {
      // mock an authentication/permission issue...
      service.getFormTeam = jest.fn(() => {
        throw new Problem(401);
      });

      const response = await appRequest.get(path);

      expect(response.statusCode).toBe(401);
      expect(response.body).toBeTruthy();
    });

    it('should handle 500', async () => {
      // mock an unexpected error...
      service.getFormTeam = jest.fn(() => {
        throw new Error();
      });

      const response = await appRequest.get(path);

      expect(response.statusCode).toBe(500);
      expect(response.body).toBeTruthy();
    });
  });

  describe('PUT', () => {
    it('should return 200', async () => {
      // mock a success return value...
      service.setUserForms = jest.fn().mockReturnValue([]);

      const response = await appRequest.put(path);

      expect(response.statusCode).toBe(200);
      expect(response.body).toBeTruthy();
    });

    it('should handle 401', async () => {
      // mock an authentication/permission issue...
      service.setUserForms = jest.fn(() => {
        throw new Problem(401);
      });

      const response = await appRequest.put(path);

      expect(response.statusCode).toBe(401);
      expect(response.body).toBeTruthy();
    });

    it('should handle 500', async () => {
      // mock an unexpected error...
      service.setUserForms = jest.fn(() => {
        throw new Error();
      });

      const response = await appRequest.put(path);

      expect(response.statusCode).toBe(500);
      expect(response.body).toBeTruthy();
    });
  });
});

describe(`${basePath}/submissions`, () => {
  const path = `${basePath}/submissions`;

  describe('GET', () => {
    it('should return 200', async () => {
      // mock a success return value...
      service.getSubmissionUsers = jest.fn().mockReturnValue([]);

      const response = await appRequest.get(path);

      expect(response.statusCode).toBe(200);
      expect(response.body).toBeTruthy();
    });

    it('should handle 401', async () => {
      // mock an authentication/permission issue...
      service.getSubmissionUsers = jest.fn(() => {
        throw new Problem(401);
      });

      const response = await appRequest.get(path);

      expect(response.statusCode).toBe(401);
      expect(response.body).toBeTruthy();
    });

    it('should handle 500', async () => {
      // mock an unexpected error...
      service.getSubmissionUsers = jest.fn(() => {
        throw new Error();
      });

      const response = await appRequest.get(path);

      expect(response.statusCode).toBe(500);
      expect(response.body).toBeTruthy();
    });
  });

  describe('PUT', () => {
    it('should return 200', async () => {
      // mock a success return value...
      service.modifySubmissionUser = jest.fn().mockReturnValue([]);
      emailService.submissionAssigned = jest.fn().mockReturnValue([]);
      emailService.submissionUnassigned = jest.fn().mockReturnValue([]);
      submissionService.read = jest.fn().mockReturnValue({ form: {} });
      service.getSubmissionUsers = jest.fn().mockReturnValue([]);

      const response = await appRequest.put(path);

      expect(response.statusCode).toBe(200);
      expect(response.body).toBeTruthy();
    });

    it('should handle 401', async () => {
      // mock an authentication/permission issue...
      service.getSubmissionUsers = jest.fn().mockReturnValue([]);
      service.modifySubmissionUser = jest.fn(() => {
        throw new Problem(401);
      });

      const response = await appRequest.put(path);

      expect(response.statusCode).toBe(401);
      expect(response.body).toBeTruthy();
    });

    it('should handle 500', async () => {
      // mock an unexpected error...
      service.getSubmissionUsers = jest.fn().mockReturnValue([]);
      service.modifySubmissionUser = jest.fn(() => {
        throw new Error();
      });

      const response = await appRequest.put(path);

      expect(response.statusCode).toBe(500);
      expect(response.body).toBeTruthy();
    });
  });
});

describe(`${basePath}/users`, () => {
  const path = `${basePath}/users`;

  describe('DELETE', () => {
    it('should return 200', async () => {
      // mock a success return value...
      service.removeMultiUsers = jest.fn().mockReturnValue({});

      const response = await appRequest.delete(path);

      expect(response.statusCode).toBe(200);
      expect(response.body).toBeTruthy();
    });

    it('should handle 401', async () => {
      // mock an authentication/permission issue...
      service.removeMultiUsers = jest.fn(() => {
        throw new Problem(401);
      });

      const response = await appRequest.delete(path);

      expect(response.statusCode).toBe(401);
      expect(response.body).toBeTruthy();
    });

    it('should handle 500', async () => {
      // mock an unexpected error...
      service.removeMultiUsers = jest.fn(() => {
        throw new Error();
      });

      const response = await appRequest.delete(path);

      expect(response.statusCode).toBe(500);
      expect(response.body).toBeTruthy();
    });
  });

  describe('GET', () => {
    it('should return 200', async () => {
      // mock a success return value...
      service.getUserForms = jest.fn().mockReturnValue([]);

      const response = await appRequest.get(path);

      expect(response.statusCode).toBe(200);
      expect(response.body).toBeTruthy();
    });

    it('should handle 401', async () => {
      // mock an authentication/permission issue...
      service.getUserForms = jest.fn(() => {
        throw new Problem(401);
      });

      const response = await appRequest.get(path);

      expect(response.statusCode).toBe(401);
      expect(response.body).toBeTruthy();
    });

    it('should handle 500', async () => {
      // mock an unexpected error...
      service.getUserForms = jest.fn(() => {
        throw new Error();
      });

      const response = await appRequest.get(path);

      expect(response.statusCode).toBe(500);
      expect(response.body).toBeTruthy();
    });
  });

  describe('PUT', () => {
    it('should return 200', async () => {
      // mock a success return value...
      service.setUserForms = jest.fn().mockReturnValue([]);

      const response = await appRequest.put(path);

      expect(response.statusCode).toBe(200);
      expect(response.body).toBeTruthy();
    });

    it('should handle 401', async () => {
      // mock an authentication/permission issue...
      service.setUserForms = jest.fn(() => {
        throw new Problem(401);
      });

      const response = await appRequest.put(path);

      expect(response.statusCode).toBe(401);
      expect(response.body).toBeTruthy();
    });

    it('should handle 500', async () => {
      // mock an unexpected error...
      service.setUserForms = jest.fn(() => {
        throw new Error();
      });

      const response = await appRequest.put(path);

      expect(response.statusCode).toBe(500);
      expect(response.body).toBeTruthy();
    });
  });
});

describe(`${basePath}/current/tenants`, () => {
  const path = `${basePath}/current/tenants`;

  describe('GET', () => {
    it('should return 200', async () => {
      userAccess.currentUser.mockImplementation((req, _res, next) => {
        req.currentUser = { idpUserId: 'user-123' };
        next();
      });
      // mock a success return value...
      tenantService.getCurrentUserTenants = jest.fn().mockReturnValue([{ id: 'tenant1', name: 'Tenant 1' }]);

      const response = await appRequest.get(path);

      expect(response.statusCode).toBe(200);
      expect(response.body).toBeTruthy();
      expect(Array.isArray(response.body)).toBe(true);
    });

    it('should handle 401', async () => {
      userAccess.currentUser.mockImplementation((req, _res, next) => {
        req.currentUser = { idpUserId: 'user-123' };
        next();
      });
      // mock an authentication/permission issue...
      tenantService.getCurrentUserTenants = jest.fn(() => {
        throw new Problem(401);
      });

      const response = await appRequest.get(path);

      expect(response.statusCode).toBe(401);
      expect(response.body).toBeTruthy();
    });

    it('should handle 500', async () => {
      userAccess.currentUser.mockImplementation((req, _res, next) => {
        req.currentUser = { idpUserId: 'user-123' };
        next();
      });
      // mock an unexpected error...
      tenantService.getCurrentUserTenants = jest.fn(() => {
        throw new Error();
      });

      const response = await appRequest.get(path);

      expect(response.statusCode).toBe(500);
      expect(response.body).toBeTruthy();
    });
  });
});
