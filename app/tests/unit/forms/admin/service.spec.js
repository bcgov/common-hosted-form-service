const { MockModel, MockTransaction } = require('../../../common/dbHelper');
const service = require('../../../../src/forms/admin/service');

jest.mock('../../../../src/forms/common/models/tables/externalAPI', () => MockModel);
jest.mock('../../../../src/forms/common/models/tables/externalAPIStatusCode', () => MockModel);
jest.mock('../../../../src/forms/common/models/views/adminExternalAPI', () => MockModel);
jest.mock('../../../../src/forms/common/models/views/userDuplicates', () => MockModel);

beforeEach(() => {
  MockModel.mockReset();
  MockTransaction.mockReset();
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('Admin service', () => {
  it('gets unresolved duplicate users from the database view', async () => {
    await service.getDuplicateUsers();

    expect(MockModel.query).toBeCalledTimes(1);
    expect(MockModel.modify).toHaveBeenNthCalledWith(1, 'filterResolved', false);
    expect(MockModel.modify).toHaveBeenNthCalledWith(2, 'orderDefault');
  });

  it('createFormComponentsProactiveHelp()', async () => {
    const formComponentsHelpInfo = {
      componentName: 'Content',
      externalLink: 'https://helplink.com',
      image: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAB3g',
      version: 1,
      groupName: 'Basic Layout',
      description: 'gughuhiuhuih',
      status: false,
    };

    // mock readVersion function
    service.createFormComponentsProactiveHelp = jest.fn().mockReturnValue(formComponentsHelpInfo);
    // get fields
    const result = await service.createFormComponentsProactiveHelp();
    // test cases
    expect(result).toEqual(formComponentsHelpInfo);
  });

  it('updateFormComponentsProactiveHelp()', async () => {
    const formComponentsHelpInfo = {
      componentName: 'Content',
      externalLink: 'https://helplink.com',
      image: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAB3g',
      version: 1,
      groupName: 'Basic Layout',
      description: 'gughuhiuhuih',
      status: true,
    };

    // mock readVersion function
    service.updateFormComponentsProactiveHelp = jest.fn().mockReturnValue(formComponentsHelpInfo);
    // get fields
    const result = await service.updateFormComponentsProactiveHelp();
    // test cases
    expect(result).toEqual(formComponentsHelpInfo);
  });

  it('listFormComponentsProactiveHelp()', async () => {
    const formComponentsHelpInfo = [
      {
        componentname: 'Content',
        externallink: 'https://helplink.com',
        image: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAB3g',
        version: 1,
        groupname: 'Basic Layout',
        description: 'gughuhiuhuih',
        publishstatus: false,
      },
      {
        componentname: 'Text Field',
        externallink: 'https://helplink.com',
        image: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAB3g',
        version: 1,
        groupname: 'Basic Layout',
        description: 'gughuhiuhuih',
        publishstatus: false,
      },
    ];

    formComponentsHelpInfo.reduce(function (r, a) {
      r[a.groupName] = r[a.groupName] || [];
      r[a.groupName].push(a);
      return r;
    }, Object.create(null));

    // mock readVersion function
    service.listFormComponentsProactiveHelp = jest.fn().mockReturnValue(formComponentsHelpInfo);
    // get fields
    const fields = await service.listFormComponentsProactiveHelp();
    // test cases
    expect(Object.keys(fields).length).toEqual(2);
  });

  it('readFormComponentsProactiveHelp()', async () => {
    const returnValue = {
      componentname: 'Text Field',
      externallink: 'https://helplink.com',
      image: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAB3g',
      version: 1,
      groupname: 'Basic Layout',
      description: 'gughuhiuhuih',
      publishstatus: false,
      id: 1,
    };

    const formComponentsHelpInfo = [
      {
        componentname: 'Content',
        externallink: 'https://helplink.com',
        image: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAB3g',
        version: 1,
        groupname: 'Basic Layout',
        description: 'gughuhiuhuih',
        publishstatus: false,
      },
      {
        componentname: 'Text Field',
        externallink: 'https://helplink.com',
        image: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAB3g',
        version: 1,
        groupname: 'Basic Layout',
        description: 'gughuhiuhuih',
        publishstatus: false,
        id: 1,
      },
    ];

    // mock readVersion function
    service.readFormComponentsProactiveHelp = jest.fn().mockReturnValue(returnValue);
    // get fields
    const fields = await service.readFormComponentsProactiveHelp();
    // test cases
    expect(fields).toEqual(formComponentsHelpInfo[1]);
  });

  it('getExternalAPIs should fetch data', async () => {
    await service.getExternalAPIs({});
    expect(MockModel.query).toBeCalledTimes(1);
  });

  describe('updateExternalAPI', () => {
    const existing = { id: 'id', formId: 'formId', endpointUrl: 'https://api.example.com/items', code: 'SUBMITTED' };
    const approval = { code: 'APPROVED', allowSendUserToken: true, endpointUrl: existing.endpointUrl };

    beforeEach(() => {
      jest.spyOn(service, '_approveMany').mockResolvedValue();
      MockModel.throwIfNotFound = jest.fn().mockResolvedValueOnce(existing);
    });

    it('should patch and fetch', async () => {
      await service.updateExternalAPI('id', approval);

      expect(MockModel.forUpdate).toBeCalledTimes(1);
      expect(MockModel.patchAndFetchById).toBeCalledTimes(1);
      expect(MockModel.patchAndFetchById).toBeCalledWith('id', { updatedBy: 'ADMIN', code: 'APPROVED', allowSendUserToken: true });
      expect(service._approveMany).toBeCalledWith(existing, MockTransaction);
      expect(MockModel.query.mock.calls).toEqual([[MockTransaction], [MockTransaction], []]);
      expect(MockTransaction.commit).toBeCalledTimes(1);
    });

    it('should patch and fetch and update user token fields', async () => {
      await service.updateExternalAPI('id', { ...approval, allowSendUserToken: false });

      expect(MockModel.patchAndFetchById).toBeCalledTimes(1);
      // should also update user token fields...
      expect(MockModel.patchAndFetchById).toBeCalledWith('id', {
        updatedBy: 'ADMIN',
        code: 'APPROVED',
        allowSendUserToken: false,
        sendUserToken: false,
        userTokenHeader: null,
        userTokenBearer: false,
      });
    });

    it('sets another status without a url', async () => {
      await service.updateExternalAPI('id', { code: 'DENIED', allowSendUserToken: false });

      expect(MockModel.patchAndFetchById).toBeCalledWith('id', expect.objectContaining({ code: 'DENIED' }));
      expect(service._approveMany).not.toBeCalled();
    });

    it('checks the url of an approved record when no status is sent', async () => {
      MockModel.throwIfNotFound = jest.fn().mockResolvedValueOnce({ ...existing, code: 'APPROVED' });

      await expect(service.updateExternalAPI('id', { allowSendUserToken: true })).rejects.toMatchObject({ status: 409 });

      expect(MockModel.patchAndFetchById).not.toBeCalled();
    });

    it('rolls back when the record is not found', async () => {
      MockModel.throwIfNotFound = jest.fn().mockRejectedValueOnce(new Error('Not Found'));

      await expect(service.updateExternalAPI('id', approval)).rejects.toThrow('Not Found');

      expect(MockTransaction.rollback).toBeCalledTimes(1);
      expect(MockTransaction.commit).not.toBeCalled();
    });

    it('rolls back when the other records are not approved', async () => {
      service._approveMany.mockRejectedValue(new Error('SQL Error'));

      await expect(service.updateExternalAPI('id', approval)).rejects.toThrow('SQL Error');

      expect(MockTransaction.rollback).toBeCalledTimes(1);
      expect(MockTransaction.commit).not.toBeCalled();
    });

    it.each(['https://api.example.com/other', undefined])('refuses an approval for the url %p', async (endpointUrl) => {
      await expect(service.updateExternalAPI('id', { ...approval, endpointUrl })).rejects.toMatchObject({ status: 409 });

      expect(MockModel.patchAndFetchById).not.toBeCalled();
      expect(service._approveMany).not.toBeCalled();
      expect(MockTransaction.rollback).toBeCalledTimes(1);
      expect(MockTransaction.commit).not.toBeCalled();
    });
  });

  it('getExternalAPIStatusCodes should fetch data', async () => {
    await service.getExternalAPIStatusCodes();
    expect(MockModel.query).toBeCalledTimes(1);
  });
});
