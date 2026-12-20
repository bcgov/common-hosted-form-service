const Knex = require('knex');
const { Model } = require('objection');

const { ExternalAPI, Form } = require('../../../../src/forms/common/models');
const { ExternalAPIStatuses } = require('../../../../src/forms/common/constants');
const service = require('../../../../src/forms/admin/service');

// Builds SQL only; no connection.
const knex = Knex({ client: 'pg' });
Model.knex(knex);

afterAll(async () => {
  await knex.destroy();
});

afterEach(() => {
  jest.restoreAllMocks();
});

const approved = { id: 'approved', formId: 'form', endpointUrl: 'https://example.gov.bc.ca/api?page=1' };

const mockMinistry = (ministry) => jest.spyOn(Form, 'query').mockReturnValueOnce({ findById: jest.fn().mockResolvedValue({ ministry }) });

// Records the queries, which resolve to the given results in turn.
const captureQueries = (...results) => {
  const builders = [];
  const query = ExternalAPI.query.bind(ExternalAPI);
  jest.spyOn(ExternalAPI, 'query').mockImplementation((trx) => {
    const builder = query(trx);
    const result = results[builders.length];
    builder.execute = result instanceof Error ? jest.fn().mockRejectedValue(result) : jest.fn().mockResolvedValue(result);
    builders.push(builder);
    return builder;
  });
  return builders;
};

const toSQL = (builder) => {
  const { sql, bindings } = builder.toKnexQuery().toSQL();
  return { sql, bindings };
};

describe('_approveMany', () => {
  it('approves the submitted records of the ministry within the url', async () => {
    mockMinistry('CITZ');
    const same = { id: 'same', endpointUrl: 'https://example.gov.bc.ca/api' };
    const below = { id: 'below', endpointUrl: 'https://example.gov.bc.ca/api/items' };
    const builders = captureQueries(
      [
        same,
        below,
        { id: 'above', endpointUrl: 'https://example.gov.bc.ca/' },
        { id: 'beside', endpointUrl: 'https://example.gov.bc.ca/apis' },
        { id: 'token', endpointUrl: 'https://example.gov.bc.ca/api', allowSendUserToken: true },
      ],
      [same, below],
      2
    );

    await service._approveMany(approved, knex);

    expect(builders.map(toSQL)).toEqual([
      {
        sql: 'select "external_api".* from "external_api" where "formId" in (select "id" from "form" where "ministry" = ?) and "code" = ?',
        bindings: ['CITZ', ExternalAPIStatuses.SUBMITTED],
      },
      {
        sql: 'select "external_api".* from "external_api" where "id" in (?, ?) and "code" = ? for update skip locked',
        bindings: ['same', 'below', ExternalAPIStatuses.SUBMITTED],
      },
      { sql: 'update "external_api" set "code" = ? where "id" in (?, ?)', bindings: [ExternalAPIStatuses.APPROVED, 'same', 'below'] },
    ]);
    expect(ExternalAPI.query.mock.calls).toEqual([[knex], [knex], [knex]]);
    expect(Form.query.mock.calls).toEqual([[knex], [knex]]);
  });

  it('checks the records again once they are locked', async () => {
    mockMinistry('CITZ');
    const found = ['kept', 'moved', 'token', 'taken'].map((id) => ({ id, endpointUrl: 'https://example.gov.bc.ca/api' }));
    const locked = [found[0], { ...found[1], endpointUrl: 'https://example.gov.bc.ca/other' }, { ...found[2], allowSendUserToken: true }];
    const builders = captureQueries(found, locked, 1);

    await service._approveMany(approved, knex);

    expect(toSQL(builders[2]).bindings).toEqual([ExternalAPIStatuses.APPROVED, 'kept']);
  });

  it('passes on an error from the update', async () => {
    mockMinistry('CITZ');
    captureQueries([], [], new Error('SQL Error'));

    await expect(service._approveMany(approved, knex)).rejects.toThrow('SQL Error');
  });

  it.each(['', null, 'C', 'citz', 'CITZ1', 'ABCDEF'])('approves no other endpoints for ministry %p', async (ministry) => {
    mockMinistry(ministry);
    const builders = captureQueries();

    await service._approveMany(approved);

    expect(builders).toHaveLength(0);
  });
});
