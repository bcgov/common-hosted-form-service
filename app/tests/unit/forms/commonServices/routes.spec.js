const request = require('supertest');

const { expressHelper } = require('../../../common/helper');

const jwtService = require('../../../../src/components/jwtService');
const userAccess = require('../../../../src/forms/auth/middleware/userAccess');
const controller = require('../../../../src/forms/commonServices/controller');

const mockJwtServiceProtect = jest.fn((_req, _res, next) => {
  next();
});
jwtService.protect = jest.fn(() => {
  return mockJwtServiceProtect;
});
userAccess.currentUser = jest.fn((_req, _res, next) => {
  next();
});

//
// Create the router and a simple Express server.
//

const router = require('../../../../src/forms/commonServices/routes');
const basePath = '/cs';
const app = expressHelper(basePath, router);
const appRequest = request(app);

afterEach(() => {
  jest.clearAllMocks();
});

describe(`${basePath}/css/idir/users`, () => {
  const path = `${basePath}/css/idir/users`;

  it('should have correct middleware for GET', async () => {
    controller.queryIdirUsers = jest.fn((_req, res) => {
      res.sendStatus(200);
    });

    await appRequest.get(path);

    expect(mockJwtServiceProtect).toBeCalledTimes(1);
    expect(userAccess.currentUser).toBeCalledTimes(1);
    expect(controller.queryIdirUsers).toBeCalledTimes(1);
  });

  it('should answer 401 without a valid token', async () => {
    mockJwtServiceProtect.mockImplementationOnce((_req, res) => {
      res.sendStatus(401);
    });
    controller.queryIdirUsers = jest.fn();

    const response = await appRequest.get(path);

    expect(response.status).toBe(401);
    expect(userAccess.currentUser).not.toBeCalled();
    expect(controller.queryIdirUsers).not.toBeCalled();
  });
});
