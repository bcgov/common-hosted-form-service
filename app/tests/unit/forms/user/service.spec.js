const { MockModel, MockTransaction } = require('../../../common/dbHelper');

jest.mock('../../../../src/forms/common/models/tables/user', () => MockModel);
jest.mock('../../../../src/forms/common/models/tables/userFormPreferences', () => MockModel);
jest.mock('../../../../src/forms/common/models/tables/label', () => MockModel);

const service = require('../../../../src/forms/user/service');
const idpService = require('../../../../src/components/idpService');

const formId = '4d33f4cb-0b72-4c3d-9e41-f2651805fee1';
const userId = 'cc8c64b7-a457-456e-ade0-09ff7ee75a2b';
const preferences = { columns: [] };

beforeEach(() => {
  MockModel.mockReset();
  MockTransaction.mockReset();
  jest.clearAllMocks();
});

idpService.findByCode = jest.fn().mockReturnValue(null);
idpService.getIdentityProviders = jest.fn().mockResolvedValue([]);

describe('list', () => {
  const idir = { idp: 'idir' };
  const basic = { idp: 'bceid-basic' };

  beforeEach(() => {
    jest.spyOn(idpService, 'findByCode').mockImplementation(async (code) => (['idir', 'bceid-basic'].includes(code) ? { code } : undefined));
    jest.spyOn(idpService, 'userSearch').mockResolvedValue([]);
  });

  afterEach(() => {
    idpService.userSearch.mockRestore();
    idpService.findByCode = jest.fn().mockReturnValue(null);
  });

  it('should search by part of a value for IDIR users', async () => {
    const params = { idpCode: 'idir', search: 'smith', fullName: 'john', stale: 'false', other: 'x' };

    await service.list(params, idir);

    expect(idpService.userSearch).toBeCalledWith({ idpCode: 'idir', search: 'smith', fullName: 'john', stale: 'false' }, { exactOnly: false });
  });

  it('should treat azureidir users as IDIR users', async () => {
    await service.list({ idpCode: 'idir', search: 'smith' }, { idp: 'azureidir' });

    expect(idpService.userSearch).toBeCalledWith({ idpCode: 'idir', search: 'smith' }, { exactOnly: false });
  });

  it('should search by exact email or username for other users', async () => {
    await service.list({ idpCode: 'idir', email: 'a@example.com', username: 'abc' }, basic);

    expect(idpService.userSearch).toBeCalledWith({ idpCode: 'idir', email: 'a@example.com', username: 'abc' }, { exactOnly: true });
  });

  it.each([
    ['part of a value from other users', { idpCode: 'idir', search: 'smith' }, basic],
    ['an idpUserId from other users', { idpCode: 'idir', idpUserId: 'abc-123' }, basic],
    ['a stale value that is not a boolean', { idpCode: 'idir', search: 'smith', stale: 'maybe' }, idir],
    ['a missing idpCode', { search: 'smith' }, idir],
    ['an unknown idpCode', { idpCode: 'nope', search: 'smith' }, idir],
    ['no search term', { idpCode: 'idir', stale: 'false' }, idir],
    ['a short search term', { idpCode: 'idir', email: 'ab' }, idir],
    ['a short term beside a longer one', { idpCode: 'idir', search: 'smith', email: 'ab' }, idir],
    ['a firstName from other users', { idpCode: 'idir', firstName: 'smith' }, basic],
    ['a lastName from other users', { idpCode: 'idir', lastName: 'smith' }, basic],
    ['repeated values', { idpCode: 'idir', email: ['a@example.com', 'b@example.com'] }, idir],
    ['object values', { idpCode: 'idir', search: { a: 'b' } }, idir],
  ])('should reject %s', async (_name, params, currentUser) => {
    await expect(service.list(params, currentUser)).rejects.toMatchObject({ status: 422 });
    expect(idpService.userSearch).not.toBeCalled();
  });

  it('should search by idpUserId for IDIR users', async () => {
    await service.list({ idpCode: 'idir', idpUserId: 'abc-123' }, idir);

    expect(idpService.userSearch).toBeCalledWith({ idpCode: 'idir', idpUserId: 'abc-123' }, { exactOnly: false });
  });

  it('should pass on a search error', async () => {
    const error = new Error('search failed');
    idpService.userSearch.mockRejectedValue(error);

    await expect(service.list({ idpCode: 'bceid-basic', email: 'a@example.com' }, basic)).rejects.toBe(error);
  });
});

describe('read', () => {
  it('should query user table by id', async () => {
    await service.read(userId);

    expect(MockModel.query).toBeCalledTimes(1);
    expect(MockModel.query).toBeCalledWith();
    expect(MockModel.findById).toBeCalledTimes(1);
    expect(MockModel.findById).toBeCalledWith(userId);
    expect(MockModel.throwIfNotFound).toBeCalledTimes(1);
    expect(MockModel.throwIfNotFound).toBeCalledWith();
  });
});

describe('readByKeycloakId', () => {
  it('should return null when keycloakId is missing', () => {
    const result = service.readByKeycloakId();

    expect(result).toBeNull();
    expect(MockModel.query).toBeCalledTimes(0);
    expect(MockModel.modify).toBeCalledTimes(0);
    expect(MockModel.first).toBeCalledTimes(0);
  });

  it('should query user by keycloakId', () => {
    const keycloakId = 'kc-user-123';

    service.readByKeycloakId(keycloakId);

    expect(MockModel.query).toBeCalledTimes(1);
    expect(MockModel.query).toBeCalledWith();
    expect(MockModel.modify).toBeCalledTimes(1);
    expect(MockModel.modify).toBeCalledWith('filterKeycloakId', keycloakId);
    expect(MockModel.first).toBeCalledTimes(1);
    expect(MockModel.first).toBeCalledWith();
  });
});

describe('update', () => {
  it('updates only the stale status and returns the safe user fields', async () => {
    const safeUser = { id: userId, idpCode: 'idir', stale: true };
    const readSafeSpy = jest.spyOn(service, 'readSafe').mockResolvedValue(safeUser);

    const result = await service.update(userId, { stale: true }, { usernameIdp: 'admin@idir' });

    expect(MockModel.patchAndFetchById).toBeCalledWith(userId, {
      stale: true,
      updatedBy: 'admin@idir',
    });
    expect(MockModel.throwIfNotFound).toBeCalledTimes(1);
    expect(readSafeSpy).toHaveBeenCalledWith(userId);
    expect(result).toEqual(safeUser);
    readSafeSpy.mockRestore();
  });

  it('rejects updates containing other user fields', async () => {
    await expect(service.update(userId, { stale: true, fullName: 'Changed' }, { usernameIdp: 'admin@idir' })).rejects.toThrow();
    expect(MockModel.patchAndFetchById).not.toBeCalled();
  });
});

describe('deleteUserPreferences', () => {
  it('should delete user form preference table by user id', async () => {
    await service.deleteUserPreferences({ id: userId });

    expect(MockModel.query).toBeCalledTimes(1);
    expect(MockModel.query).toBeCalledWith();
    expect(MockModel.delete).toBeCalledTimes(1);
    expect(MockModel.delete).toBeCalledWith();
    expect(MockModel.where).toBeCalledTimes(1);
    expect(MockModel.where).toBeCalledWith('userId', userId);
    expect(MockModel.throwIfNotFound).toBeCalledTimes(1);
    expect(MockModel.throwIfNotFound).toBeCalledWith();
  });
});

describe('readUserPreferences', () => {
  it('should query user form preference table by user id', async () => {
    await service.readUserPreferences({ id: userId });

    expect(MockModel.query).toBeCalledTimes(1);
    expect(MockModel.query).toBeCalledWith();
    expect(MockModel.where).toBeCalledTimes(1);
    expect(MockModel.where).toBeCalledWith('userId', userId);
  });
});

describe('deleteUserFormPreferences', () => {
  it('should delete user form preference table by user id', async () => {
    await service.deleteUserFormPreferences({ id: userId }, formId);

    expect(MockModel.query).toBeCalledTimes(1);
    expect(MockModel.query).toBeCalledWith();
    expect(MockModel.deleteById).toBeCalledTimes(1);
    expect(MockModel.deleteById).toBeCalledWith([userId, formId]);
    expect(MockModel.throwIfNotFound).toBeCalledTimes(1);
    expect(MockModel.throwIfNotFound).toBeCalledWith();
  });
});

describe('readUserFormPreferences', () => {
  it('should query user form preference table by user id', async () => {
    await service.readUserFormPreferences({ id: userId }, formId);

    expect(MockModel.query).toBeCalledTimes(1);
    expect(MockModel.query).toBeCalledWith();
    expect(MockModel.findById).toBeCalledTimes(1);
    expect(MockModel.findById).toBeCalledWith([userId, formId]);
    expect(MockModel.first).toBeCalledTimes(1);
    expect(MockModel.first).toBeCalledWith();
  });
});

describe('readUserLabels', () => {
  it('should query user labels by user id', async () => {
    await service.readUserLabels({ id: userId });

    expect(MockModel.query).toBeCalledTimes(1);
    expect(MockModel.query).toBeCalledWith();
    expect(MockModel.where).toBeCalledTimes(1);
    expect(MockModel.where).toBeCalledWith('userId', userId);
    expect(MockModel.select).toBeCalledWith('labelText');
  });
});

describe('updateUserLabels', () => {
  const body = ['survey', 'registration', 'feedback'];

  it('should insert new labels', async () => {
    MockModel.mockResolvedValue(undefined);

    await service.updateUserLabels({ id: userId }, body);

    expect(MockModel.startTransaction).toBeCalledTimes(1);
    expect(MockModel.query).toBeCalledTimes(body.length * 2 + 1);
    expect(MockModel.query).toBeCalledWith(expect.anything());
    expect(MockModel.insert).toBeCalledTimes(body.length);
    expect(MockModel.insert).toBeCalledWith({
      id: expect.any(String),
      userId: userId,
      labelText: expect.any(String),
    });
    expect(MockTransaction.commit).toBeCalledTimes(1);
  });

  it('should throw when invalid options are provided', () => {
    MockModel.mockResolvedValue(undefined);
    const fn = (currentUser, body) => service.updateUserLabels(currentUser, body);

    expect(fn({ id: userId }, undefined)).rejects.toThrow();
    expect(fn({ id: userId }, {})).rejects.toThrow();
    expect(MockModel.startTransaction).toBeCalledTimes(0);
    expect(MockModel.query).toBeCalledTimes(0);
  });

  it('should handle empty label body', async () => {
    await service.updateUserLabels({ id: userId }, []);

    expect(MockModel.startTransaction).toBeCalledTimes(1);
    expect(MockModel.query).toBeCalledTimes(1);
    expect(MockModel.insert).not.toBeCalled();
    expect(MockTransaction.commit).toBeCalledTimes(1);
  });
});

describe('updateUserPreferences', () => {
  const body = {
    forms: [
      {
        formId: formId,
        preferences: preferences,
      },
    ],
  };
  const readUserPreferencesSpy = jest.spyOn(service, 'readUserPreferences');
  const readUserFormPreferencesSpy = jest.spyOn(service, 'readUserFormPreferences');

  beforeEach(() => {
    readUserPreferencesSpy.mockReset();
    readUserFormPreferencesSpy.mockReset();
  });

  it('should throw when invalid options are provided', () => {
    MockModel.mockResolvedValue(undefined);
    const fn = (currentUser, body) => service.updateUserPreferences(currentUser, body);

    expect(fn({ id: userId }, undefined)).rejects.toThrow();
    expect(fn({ id: userId }, {})).rejects.toThrow();
    expect(fn({ id: userId }, { forms: {} })).rejects.toThrow();
    expect(MockModel.startTransaction).toBeCalledTimes(0);
    expect(MockModel.query).toBeCalledTimes(0);
  });

  it('should insert preferences', async () => {
    MockModel.mockResolvedValue(undefined);
    readUserPreferencesSpy.mockResolvedValue(undefined);
    readUserFormPreferencesSpy.mockResolvedValue(undefined);

    await service.updateUserPreferences({ id: userId }, body);

    expect(MockModel.startTransaction).toBeCalledTimes(1);
    expect(MockModel.query).toBeCalledTimes(1);
    expect(MockModel.query).toBeCalledWith(expect.anything());
    expect(MockModel.insert).toBeCalledTimes(1);
    expect(MockModel.insert).toBeCalledWith({
      userId: userId,
      formId: formId,
      preferences: preferences,
      createdBy: undefined,
    });
    expect(MockTransaction.commit).toBeCalledTimes(1);
  });

  it('should update preferences', async () => {
    MockModel.mockResolvedValue({});
    readUserPreferencesSpy.mockResolvedValue({});
    readUserFormPreferencesSpy.mockResolvedValue({});

    await service.updateUserPreferences({ id: userId }, body);

    expect(MockModel.startTransaction).toBeCalledTimes(1);
    expect(MockModel.query).toBeCalledTimes(1);
    expect(MockModel.query).toBeCalledWith(expect.anything());
    expect(MockModel.patchAndFetchById).toBeCalledTimes(1);
    expect(MockModel.patchAndFetchById).toBeCalledWith([userId, formId], {
      preferences: preferences,
      updatedBy: undefined,
    });
    expect(MockTransaction.commit).toBeCalledTimes(1);
  });
});

describe('updateUserFormPreferences', () => {
  const readUserFormPreferencesSpy = jest.spyOn(service, 'readUserFormPreferences');

  beforeEach(() => {
    readUserFormPreferencesSpy.mockReset();
  });

  it('should insert preferences', async () => {
    MockModel.mockReset();
    MockTransaction.mockReset();

    MockModel.mockResolvedValue(undefined);
    readUserFormPreferencesSpy.mockResolvedValue(undefined);
    await service.updateUserFormPreferences({ id: userId }, formId, preferences);

    expect(MockModel.startTransaction).toBeCalledTimes(1);
    expect(MockModel.query).toBeCalledTimes(1);
    expect(MockModel.query).toBeCalledWith(expect.anything());
    expect(MockModel.insertAndFetch).toBeCalledTimes(1);
    expect(MockModel.insertAndFetch).toBeCalledWith({
      userId: userId,
      formId: formId,
      preferences: preferences,
      createdBy: undefined,
    });
    expect(MockTransaction.commit).toBeCalledTimes(1);
  });

  it('should update preferences', async () => {
    MockModel.mockResolvedValue({});
    readUserFormPreferencesSpy.mockResolvedValue({});

    await service.updateUserFormPreferences({ id: userId }, formId, preferences);

    expect(MockModel.startTransaction).toBeCalledTimes(1);
    expect(MockModel.query).toBeCalledTimes(1);
    expect(MockModel.query).toBeCalledWith(expect.anything());
    expect(MockModel.patchAndFetchById).toBeCalledTimes(1);
    expect(MockModel.patchAndFetchById).toBeCalledWith([userId, formId], {
      preferences: preferences,
      updatedBy: undefined,
    });
    expect(MockTransaction.commit).toBeCalledTimes(1);
  });

  it('should handle errors gracefully', async () => {
    MockModel.mockResolvedValue(undefined);
    readUserFormPreferencesSpy.mockImplementation(() => {
      throw new Error();
    });

    const fn = () => service.updateUserFormPreferences({ id: userId }, formId, preferences);

    await expect(fn()).rejects.toThrow();
    expect(MockModel.startTransaction).toBeCalledTimes(0);
    expect(MockModel.query).toBeCalledTimes(0);
  });
});
