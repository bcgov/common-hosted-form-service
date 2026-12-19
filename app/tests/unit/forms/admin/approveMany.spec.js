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

// Records the queries. The first finds the given records.
const captureQueries = (submitted = []) => {
  const builders = [];
  const query = ExternalAPI.query.bind(ExternalAPI);
  jest.spyOn(ExternalAPI, 'query').mockImplementation((trx) => {
    const builder = query(trx);
    builder.execute = jest.fn().mockResolvedValue(builders.length ? 0 : submitted);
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
    const builders = captureQueries([
      { id: 'same', endpointUrl: 'https://example.gov.bc.ca/api' },
      { id: 'below', endpointUrl: 'https://example.gov.bc.ca/api/items' },
      { id: 'above', endpointUrl: 'https://example.gov.bc.ca/' },
      { id: 'beside', endpointUrl: 'https://example.gov.bc.ca/apis' },
      { id: 'token', endpointUrl: 'https://example.gov.bc.ca/api', allowSendUserToken: true },
    ]);

    await service._approveMany(approved);

    expect(builders.map(toSQL)).toEqual([
      {
        sql: 'select "external_api".* from "external_api" where "formId" in (select "id" from "form" where "ministry" = ?) and "code" = ? for update skip locked',
        bindings: ['CITZ', ExternalAPIStatuses.SUBMITTED],
      },
      { sql: 'update "external_api" set "code" = ? where "id" in (?, ?)', bindings: [ExternalAPIStatuses.APPROVED, 'same', 'below'] },
    ]);
  });

  it.each(['', null, 'C', 'citz', 'CITZ1', 'ABCDEF'])('approves no other endpoints for ministry %p', async (ministry) => {
    mockMinistry(ministry);
    const builders = captureQueries();

    await service._approveMany(approved);

    expect(builders).toHaveLength(0);
  });
});
