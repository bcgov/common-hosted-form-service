const controller = require('../../../../src/forms/commonServices/controller');
const service = require('../../../../src/forms/commonServices/service');

const { getMockRes } = require('@jest-mock/express');

const req = {
  query: { firstName: 'Jane', lastName: 'Smith' },
  currentUser: { idp: 'idir' },
};

afterEach(() => {
  jest.restoreAllMocks();
});

describe('query idir users', () => {
  it('should answer 200 with the users', async () => {
    const users = { data: [{ firstName: 'Jane', lastName: 'Smith' }] };
    jest.spyOn(service, 'queryIdirUsers').mockResolvedValue(users);
    const { res, next } = getMockRes();

    await controller.queryIdirUsers(req, res, next);

    expect(service.queryIdirUsers).toHaveBeenCalledWith(req.query, req.currentUser);
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith(users);
    expect(next).not.toHaveBeenCalled();
  });

  it('should forward service errors', async () => {
    const error = new Error('failed');
    jest.spyOn(service, 'queryIdirUsers').mockRejectedValue(error);
    const { res, next } = getMockRes();

    await controller.queryIdirUsers(req, res, next);

    expect(next).toHaveBeenCalledWith(error);
    expect(res.json).not.toHaveBeenCalled();
  });
});
