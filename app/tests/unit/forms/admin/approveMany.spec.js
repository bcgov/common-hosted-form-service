const Knex = require('knex');
const { Model } = require('objection');

const { AdminExternalAPI, ExternalAPI } = require('../../../../src/forms/common/models');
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

const data = { code: ExternalAPIStatuses.APPROVED, endpointUrl: 'https://example.gov.bc.ca/api?page=1' };

const mockMinistry = (ministry) => jest.spyOn(AdminExternalAPI, 'query').mockReturnValue({ findById: jest.fn().mockResolvedValue({ ministry }) });

const captureUpdates = () => {
  const builders = [];
  const query = ExternalAPI.query.bind(ExternalAPI);
  jest.spyOn(ExternalAPI, 'query').mockImplementation((trx) => {
    const builder = query(trx);
    builder.execute = jest.fn().mockResolvedValue(0);
    builders.push(builder);
    return builder;
  });
  return builders;
};

describe('_approveMany', () => {
  it('passes the ministry as a binding', async () => {
    mockMinistry('CITZ');
    const builders = captureUpdates();

    await service._approveMany('id', data);

    expect(builders).toHaveLength(1);
    const { sql, bindings } = builders[0].toKnexQuery().toSQL();
    expect(sql).toBe('update "external_api" set "code" = ? where "formId" in (select "id" from "form" where "ministry" = ?) and "endpointUrl" ilike ? and "code" = ?');
    expect(bindings).toEqual([ExternalAPIStatuses.APPROVED, 'CITZ', 'https://example.gov.bc.ca/api%', ExternalAPIStatuses.SUBMITTED]);
  });

  it.each(['', 'C', 'citz', 'CITZ1', 'ABCDEF'])('approves no other endpoints for ministry %p', async (ministry) => {
    mockMinistry(ministry);
    const builders = captureUpdates();

    await service._approveMany('id', data);

    expect(builders).toHaveLength(0);
  });
});
