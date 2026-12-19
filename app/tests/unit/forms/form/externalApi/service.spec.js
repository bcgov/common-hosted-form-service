const { MockModel, MockTransaction } = require('../../../../common/dbHelper');

const uuid = require('uuid');

const { ExternalAPIStatuses } = require('../../../../../src/forms/common/constants');
const service = require('../../../../../src/forms/form/externalApi/service');
const { ENCRYPTION_ALGORITHMS } = require('../../../../../src/components/encryptionService');

jest.mock('../../../../../src/forms/common/models/tables/externalAPI', () => MockModel);

beforeEach(() => {
  MockModel.mockReset();
  MockTransaction.mockReset();
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('checkAllowSendUserToken', () => {
  let validData = null;
  beforeEach(() => {
    validData = {
      id: uuid.v4(),
      formId: uuid.v4(),
      name: 'test_api',
      endpointUrl: 'http://external.api/',
      sendApiKey: true,
      apiKeyHeader: 'X-API-KEY',
      apiKey: 'my-api-key',
      sendUserToken: true,
      userTokenHeader: 'Authorization',
      userTokenBearer: true,
      sendUserInfo: true,
      userInfoHeader: 'X-API-USER',
      userInfoEncrypted: true,
      userInfoEncryptionKey: '0489aa2a7882dc53be7c76db43be1800e56627c31a88a0011d85ccc255b79d00',
      userInfoEncryptionAlgo: ENCRYPTION_ALGORITHMS.AES_256_GCM,
      code: ExternalAPIStatuses.SUBMITTED,
    };
  });

  it('should not throw errors with valid data', () => {
    service.checkAllowSendUserToken(validData, true);
  });

  it('should throw 422 with no data', () => {
    expect(() => service.checkAllowSendUserToken(undefined, true)).toThrow();
  });

  it('should throw 422 when sendUserToken = true but not allowed', () => {
    expect(() => service.checkAllowSendUserToken(validData, false)).toThrow();
  });

  it('should blank out user token fields when not allowed', () => {
    validData.sendUserToken = false;
    service.checkAllowSendUserToken(validData, false);
    expect(validData.sendUserToken).toBe(false);
    expect(validData.userTokenHeader).toBe(null);
    expect(validData.userTokenBearer).toBe(false);
  });
});

describe('validateExternalAPI', () => {
  let validData = null;
  beforeEach(() => {
    validData = {
      id: uuid.v4(),
      formId: uuid.v4(),
      name: 'test_api',
      endpointUrl: 'http://external.api/',
      sendApiKey: true,
      apiKeyHeader: 'X-API-KEY',
      apiKey: 'my-api-key',
      sendUserToken: true,
      userTokenHeader: 'Authorization',
      userTokenBearer: true,
      sendUserInfo: true,
      userInfoHeader: 'X-API-USER',
      userInfoEncrypted: true,
      userInfoEncryptionKey: '0489aa2a7882dc53be7c76db43be1800e56627c31a88a0011d85ccc255b79d00',
      userInfoEncryptionAlgo: ENCRYPTION_ALGORITHMS.AES_256_GCM,
      code: ExternalAPIStatuses.SUBMITTED,
    };
  });
  it('should not throw errors with valid data', () => {
    service.validateExternalAPI(validData);
  });

  it('should throw 422 with no data', () => {
    expect(() => service.validateExternalAPI(undefined)).toThrow();
  });

  it('should throw 422 when userInfo encryption options are invalid', () => {
    validData.userInfoEncryptionKey = null;
    expect(() => service.validateExternalAPI(undefined)).toThrow();
  });

  it('should throw 422 when userInfoEncryptionAlgo is invalid', () => {
    validData.userInfoEncryptionAlgo = 'not valid!';
    expect(() => service.validateExternalAPI(undefined)).toThrow();
  });

  it('should throw 422 when sendApiKey is true with no header', () => {
    validData.apiKeyHeader = null;
    expect(() => service.validateExternalAPI(undefined)).toThrow();
  });

  it('should throw 422 when sendApiKey is true with no key', () => {
    validData.apiKey = null;
    expect(() => service.validateExternalAPI(undefined)).toThrow();
  });

  it('should throw 422 when sendUserInfo (encrypted) is true with no header', () => {
    validData.userInfoHeader = null;
    expect(() => service.validateExternalAPI(undefined)).toThrow();
  });

  it('should throw 422 when sendUserInfo (encrypted) is true with no header', () => {
    validData.userInfoHeader = null;
    expect(() => service.validateExternalAPI(undefined)).toThrow();
  });

  it.each(['https://api.example.com', 'https://api.example.com:8443/v1/items?page=1', 'http://service.example/items'])('accepts endpointUrl %p', (endpointUrl) => {
    expect(() => service.validateExternalAPI({ ...validData, endpointUrl })).not.toThrow();
  });

  it.each([undefined, null, '', 42, ['https://api.example.com'], 'ftp://api.example.com', 'api.example.com'])('refuses endpointUrl %p without a web protocol', (endpointUrl) => {
    expect(() => service.validateExternalAPI({ ...validData, endpointUrl })).toThrow(
      expect.objectContaining({ status: 422, message: expect.stringContaining("must start with 'http://' or 'https://'") })
    );
  });

  it.each(['https://', 'https://%', 'https://user@api.example.com', 'https://user:word@api.example.com/items', 'https://:word@api.example.com'])(
    'refuses endpointUrl %p',
    (endpointUrl) => {
      expect(() => service.validateExternalAPI({ ...validData, endpointUrl })).toThrow(
        expect.objectContaining({ status: 422, message: expect.stringContaining('valid URL with no username or password') })
      );
    }
  );
});

describe('createExternalAPI', () => {
  const user = { usernameIdp: 'username' };
  let validData = null;

  beforeEach(() => {
    MockModel.mockReset();
    MockTransaction.mockReset();
    validData = {
      id: uuid.v4(),
      formId: uuid.v4(),
      name: 'test_api',
      endpointUrl: 'http://external.api/',
      sendApiKey: true,
      apiKeyHeader: 'X-API-KEY',
      apiKey: 'my-api-key',
      allowSendUserToken: false,
      sendUserToken: false,
      userTokenHeader: null,
      userTokenBearer: false,
      sendUserInfo: true,
      userInfoHeader: 'X-API-USER',
      userInfoEncrypted: true,
      userInfoEncryptionKey: '0489aa2a7882dc53be7c76db43be1800e56627c31a88a0011d85ccc255b79d00',
      userInfoEncryptionAlgo: ENCRYPTION_ALGORITHMS.AES_256_GCM,
      code: ExternalAPIStatuses.SUBMITTED,
    };
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('inserts the fields of the request with a server id, form, status and user', async () => {
    service._updateAllPreApproved = jest.fn().mockResolvedValueOnce(0);
    const formId = uuid.v4();

    await service.createExternalAPI(formId, { ...validData, code: ExternalAPIStatuses.APPROVED, allowSendUserToken: true, createdBy: 'someone', updatedBy: 'someone' }, user);

    const record = {
      id: expect.any(String),
      formId,
      code: ExternalAPIStatuses.SUBMITTED,
      createdBy: user.usernameIdp,
      name: validData.name,
      endpointUrl: validData.endpointUrl,
      sendApiKey: validData.sendApiKey,
      apiKeyHeader: validData.apiKeyHeader,
      apiKey: validData.apiKey,
      allowSendUserToken: false,
      sendUserToken: false,
      userTokenHeader: null,
      userTokenBearer: false,
      sendUserInfo: validData.sendUserInfo,
    };
    expect(MockModel.insert).toBeCalledTimes(1);
    expect(MockModel.insert.mock.calls[0]).toStrictEqual([record]);
    const { id } = MockModel.insert.mock.calls[0][0];
    expect(id).not.toBe(validData.id);
    expect(MockModel.findById).toHaveBeenLastCalledWith(id);
    expect(service._updateAllPreApproved).toBeCalledWith(formId, record, expect.anything());
  });

  it('should raise errors', async () => {
    MockModel.insert = jest.fn().mockRejectedValueOnce(new Error('SQL Error'));
    await expect(service.createExternalAPI(validData.formId, validData, user)).rejects.toThrow();
  });
});

describe('updateExternalAPI', () => {
  const user = { usernameIdp: 'username' };
  let validData = null;

  beforeEach(() => {
    MockModel.mockReset();
    MockTransaction.mockReset();
    validData = {
      id: uuid.v4(),
      formId: uuid.v4(),
      name: 'test_api',
      endpointUrl: 'http://external.api/',
      sendApiKey: true,
      apiKeyHeader: 'X-API-KEY',
      apiKey: 'my-api-key',
      allowSendUserToken: false,
      sendUserToken: false,
      userTokenHeader: null,
      userTokenBearer: false,
      sendUserInfo: true,
      userInfoHeader: 'X-API-USER',
      userInfoEncrypted: true,
      userInfoEncryptionKey: '0489aa2a7882dc53be7c76db43be1800e56627c31a88a0011d85ccc255b79d00',
      userInfoEncryptionAlgo: ENCRYPTION_ALGORITHMS.AES_256_GCM,
      code: ExternalAPIStatuses.SUBMITTED,
    };
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('should update valid data', async () => {
    service._updateAllPreApproved = jest.fn().mockResolvedValueOnce(0);
    MockModel.throwIfNotFound = jest.fn().mockResolvedValueOnce({ ...validData });

    // we do not update (status) code - must stay SUBMITTED
    validData.code = ExternalAPIStatuses.APPROVED;

    await service.updateExternalAPI(validData.formId, validData.id, validData, user);
    expect(MockModel.update).toBeCalledTimes(1);
    expect(MockModel.update).toBeCalledWith({
      updatedBy: user.usernameIdp,
      code: ExternalAPIStatuses.SUBMITTED,
      formId: validData.formId,
      name: validData.name,
      endpointUrl: validData.endpointUrl,
      sendApiKey: validData.sendApiKey,
      apiKeyHeader: validData.apiKeyHeader,
      apiKey: validData.apiKey,
      allowSendUserToken: validData.allowSendUserToken,
      sendUserToken: validData.sendUserToken,
      userTokenHeader: validData.userTokenHeader,
      userTokenBearer: validData.userTokenBearer,
      sendUserInfo: validData.sendUserInfo,
    });
    expect(service._updateAllPreApproved).toBeCalledWith(validData.formId, MockModel.update.mock.calls[0][0], expect.anything());
    expect(MockModel.findById).toHaveBeenLastCalledWith(validData.id);
  });

  it('updates and returns the record and form of the route', async () => {
    service._updateAllPreApproved = jest.fn().mockResolvedValueOnce(0);
    const { id, formId } = validData;
    MockModel.throwIfNotFound = jest.fn().mockResolvedValueOnce({ ...validData });

    await service.updateExternalAPI(formId, id, { ...validData, id: uuid.v4(), formId: uuid.v4(), createdBy: 'someone', updatedBy: 'someone' }, user);

    expect(MockModel.modify.mock.calls).toEqual([
      ['findByIdAndFormId', id, formId],
      ['findByIdAndFormId', id, formId],
    ]);
    expect(MockModel.forUpdate).toBeCalledTimes(1);
    const [record] = MockModel.update.mock.calls[0];
    expect(record.formId).toBe(formId);
    expect(record.updatedBy).toBe(user.usernameIdp);
    expect(record).not.toHaveProperty('id');
    expect(record).not.toHaveProperty('createdBy');
    expect(MockModel.findById).toHaveBeenLastCalledWith(id);
  });

  it.each([
    ['http://external.api/?page=2', ExternalAPIStatuses.APPROVED],
    ['http://external.api/items', ExternalAPIStatuses.SUBMITTED],
  ])('saves an approved record with the url %s as %s', async (endpointUrl, code) => {
    service._updateAllPreApproved = jest.fn().mockResolvedValueOnce(0);
    MockModel.throwIfNotFound = jest.fn().mockResolvedValueOnce({ ...validData, code: ExternalAPIStatuses.APPROVED });

    await service.updateExternalAPI(validData.formId, validData.id, { ...validData, endpointUrl }, user);

    expect(MockModel.update).toBeCalledWith(expect.objectContaining({ endpointUrl, code }));
  });

  it('should update user token fields when allowed', async () => {
    // mark as allowed by admin, and set some user token config values...
    validData.allowSendUserToken = true;
    validData.sendUserToken = true;
    validData.userTokenHeader = 'Authorization';
    validData.userTokenBearer = true;
    validData.sendUserInfo = false;
    MockModel.throwIfNotFound = jest.fn().mockResolvedValueOnce({ ...validData });
    service._updateAllPreApproved = jest.fn().mockResolvedValueOnce(0);

    await service.updateExternalAPI(validData.formId, validData.id, validData, user);
    expect(MockModel.update).toBeCalledTimes(1);
    expect(MockModel.update).toBeCalledWith({
      updatedBy: user.usernameIdp,
      code: ExternalAPIStatuses.SUBMITTED,
      formId: validData.formId,
      name: validData.name,
      endpointUrl: validData.endpointUrl,
      sendApiKey: validData.sendApiKey,
      apiKeyHeader: validData.apiKeyHeader,
      apiKey: validData.apiKey,
      allowSendUserToken: validData.allowSendUserToken,
      sendUserToken: validData.sendUserToken,
      userTokenHeader: validData.userTokenHeader,
      userTokenBearer: validData.userTokenBearer,
      sendUserInfo: validData.sendUserInfo,
    });
  });

  it('should blank out user token fields when not allowed', async () => {
    // mark as allowed by admin, and set some user token config values...
    validData.allowSendUserToken = false;
    validData.sendUserToken = false; // don't want to throw a 422...
    validData.userTokenHeader = 'Authorization';
    validData.userTokenBearer = true;
    MockModel.throwIfNotFound = jest.fn().mockResolvedValueOnce({ ...validData });
    service._updateAllPreApproved = jest.fn().mockResolvedValueOnce(0);

    await service.updateExternalAPI(validData.formId, validData.id, validData, user);
    expect(MockModel.update).toBeCalledTimes(1);
    expect(MockModel.update).toBeCalledWith({
      updatedBy: user.usernameIdp,
      code: ExternalAPIStatuses.SUBMITTED,
      allowSendUserToken: false,
      sendUserToken: false,
      userTokenHeader: null,
      userTokenBearer: false,
      formId: validData.formId,
      name: validData.name,
      endpointUrl: validData.endpointUrl,
      sendApiKey: validData.sendApiKey,
      apiKeyHeader: validData.apiKeyHeader,
      apiKey: validData.apiKey,
      sendUserInfo: validData.sendUserInfo,
    });
  });

  describe('when the record is not saved', () => {
    const expectRollback = () => {
      expect(MockTransaction.rollback).toBeCalledTimes(1);
      expect(MockTransaction.commit).not.toBeCalled();
    };

    it('should throw error when not found', async () => {
      MockModel.throwIfNotFound = jest.fn().mockRejectedValueOnce(new Error('Not Found'));
      await expect(service.updateExternalAPI(validData.formId, validData.id, validData, user)).rejects.toThrow('Not Found');
      expectRollback();
    });

    it('refuses to send user tokens when not allowed', async () => {
      MockModel.throwIfNotFound = jest.fn().mockResolvedValueOnce({ ...validData });
      await expect(service.updateExternalAPI(validData.formId, validData.id, { ...validData, sendUserToken: true, userTokenHeader: 'Authorization' }, user)).rejects.toMatchObject({
        status: 422,
      });
      expect(MockModel.update).not.toBeCalled();
      expectRollback();
    });

    it('should raise errors', async () => {
      MockModel.throwIfNotFound = jest.fn().mockResolvedValueOnce({ ...validData });
      MockModel.update = jest.fn().mockRejectedValueOnce(new Error('SQL Error'));
      await expect(service.updateExternalAPI(validData.formId, validData.id, validData, user)).rejects.toThrow('SQL Error');
      expectRollback();
    });

    it('refuses an invalid endpointUrl', async () => {
      await expect(service.updateExternalAPI(validData.formId, validData.id, { ...validData, endpointUrl: 'https://' }, user)).rejects.toMatchObject({ status: 422 });
      expect(MockModel.startTransaction).not.toBeCalled();
    });
  });
});
