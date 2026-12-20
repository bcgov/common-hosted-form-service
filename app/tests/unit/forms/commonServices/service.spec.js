const Problem = require('api-problem');

const cssService = require('../../../../src/components/cssService');
const service = require('../../../../src/forms/commonServices/service');

const idir = { idp: 'idir' };
const found = { data: [{ firstName: 'Jane' }] };

beforeEach(() => {
  jest.spyOn(cssService, 'queryIdirUsers').mockResolvedValue(found);
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('queryIdirUsers', () => {
  it.each(['idir', 'azureidir'])('searches for %s users', async (idp) => {
    await expect(service.queryIdirUsers({ firstName: 'Jane' }, { idp })).resolves.toBe(found);

    expect(cssService.queryIdirUsers).toHaveBeenCalledWith({ firstName: 'Jane' });
  });

  it.each([[{ idp: 'bceid-basic' }], [{ idp: 'bceid-business' }], [{ idp: 'bcservicescard' }], [{ idp: 'public', public: true }], [{}], [undefined]])(
    'answers 403 to %j',
    async (currentUser) => {
      await expect(service.queryIdirUsers({ firstName: 'Jane' }, currentUser)).rejects.toMatchObject({ status: 403 });

      expect(cssService.queryIdirUsers).not.toHaveBeenCalled();
    }
  );

  it.each([401, 403, 422, 503])('answers 502 when the search fails with %i', async (status) => {
    cssService.queryIdirUsers.mockRejectedValue(new Problem(status));

    await expect(service.queryIdirUsers({ firstName: 'Jane' }, idir)).rejects.toMatchObject({ status: 502 });
  });

  it('sends only the search terms that have a value', async () => {
    await service.queryIdirUsers({ email: 'jane@example.com', firstName: '', lastName: ' Li ', guid: 'ab12', other: 'x' }, idir);

    expect(cssService.queryIdirUsers).toHaveBeenCalledWith({ email: 'jane@example.com', lastName: 'Li', guid: 'ab12' });
  });

  it.each([
    ['no parameters', undefined],
    ['no search term', { other: 'abc' }],
    ['empty search terms', { email: '', lastName: '' }],
    ['a short search term', { lastName: 'L' }],
    ['a short search term with spaces', { lastName: ' L ' }],
    ['a short search term beside a longer one', { firstName: 'Jane', lastName: 'L' }],
    ['a repeated search term', { lastName: ['Li', 'Ng'] }],
    ['a nested search term', { lastName: { a: 'Li' } }],
  ])('answers 422 to %s', async (_name, params) => {
    await expect(service.queryIdirUsers(params, idir)).rejects.toMatchObject({ status: 422 });

    expect(cssService.queryIdirUsers).not.toHaveBeenCalled();
  });
});
