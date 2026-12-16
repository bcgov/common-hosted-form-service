const Knex = require('knex');
const { Model } = require('objection');

const service = require('../../../../src/forms/form/service');

// Builds SQL only; no connection.
const knex = Knex({ client: 'pg' });
Model.knex(knex);

afterAll(async () => {
  await knex.destroy();
});

afterEach(() => {
  jest.restoreAllMocks();
});

const fields = ['firstName', 'address.city'];

describe('listSubmissionFields', () => {
  it('selects field paths from submission data', () => {
    const { sql, bindings } = service.listSubmissionFields('version-1', fields).toKnexQuery().toSQL();

    expect(sql).toBe(
      'select "id", "submission"#>?::text[] as "firstName", "submission"#>?::text[] as "city" from "form_submission" where "formVersionId" = ? order by "createdAt" desc'
    );
    expect(bindings).toEqual([['data', 'firstName'], ['data', 'address', 'city'], 'version-1']);
  });
});

describe('listFormSubmissions', () => {
  it('selects the given fields from submission data', async () => {
    const initQuery = service._initFormSubmissionsListQuery;
    let query;
    jest.spyOn(service, 'readForm').mockResolvedValue({ id: 'form-1' });
    jest.spyOn(service, '_initFormSubmissionsListQuery').mockImplementation((...args) => {
      query = initQuery(...args);
      query.execute = jest.fn().mockResolvedValue([]);
      return query;
    });

    await service.listFormSubmissions('form-1', { fields: fields.join(',') }, {});

    const { sql, bindings } = query.toKnexQuery().toSQL();
    expect(sql).toBe(
      'select "confirmationId", "createdAt", "formId", "formSubmissionStatusCode", "submissionId", "deleted", "createdBy", "formVersionId", ' +
        '"submission"#>?::text[] as "firstName", "submission"#>?::text[] as "city", "submission"#>?::text[] as "lateEntry" ' +
        'from "submissions_vw" where "formId" = ? order by "createdAt" DESC'
    );
    expect(bindings).toEqual([['data', 'firstName'], ['data', 'address', 'city'], ['data', 'lateEntry'], 'form-1']);
  });
});
