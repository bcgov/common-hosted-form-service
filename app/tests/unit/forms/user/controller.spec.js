const { getMockReq, getMockRes } = require('@jest-mock/express');

const controller = require('../../../../src/forms/user/controller');
const service = require('../../../../src/forms/user/service');

afterEach(() => {
  jest.restoreAllMocks();
});

describe('list', () => {
  const req = getMockReq({ query: { idpCode: 'idir', email: 'a@example.com' }, currentUser: { idp: 'idir' } });

  it('should search with the query and the current user', async () => {
    const users = [{ id: '1' }];
    jest.spyOn(service, 'list').mockResolvedValue(users);
    const { res, next } = getMockRes();

    await controller.list(req, res, next);

    expect(service.list).toBeCalledWith(req.query, req.currentUser);
    expect(res.status).toBeCalledWith(200);
    expect(res.json).toBeCalledWith(users);
    expect(next).not.toBeCalled();
  });

  it('should pass on an error', async () => {
    const error = new Error('search failed');
    jest.spyOn(service, 'list').mockRejectedValue(error);
    const { res, next } = getMockRes();

    await controller.list(req, res, next);

    expect(next).toBeCalledWith(error);
    expect(res.status).not.toBeCalled();
  });
});
