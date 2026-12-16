const Knex = require('knex');

const { FormSubmissionUserPermissions } = require('../../../../../../src/forms/common/models');

// Builds SQL only; no connection.
const knex = Knex({ client: 'pg' });

afterAll(async () => {
  await knex.destroy();
});

describe('filterByPermissions', () => {
  it('passes permissions as bindings', () => {
    const { sql, bindings } = FormSubmissionUserPermissions.query(knex)
      .modify('filterSubmissionId', 'submission-1')
      .modify('filterByPermissions', ['submission_read', 'submission_update'])
      .toKnexQuery()
      .toSQL();

    expect(sql).toBe(
      'select "form_submission_users_vw".* from "form_submission_users_vw" where "formSubmissionId" = ? and ' +
        '((array_length("permissions", 1) > 0 and (? = ANY("permissions") or ? = ANY("permissions"))))'
    );
    expect(bindings).toEqual(['submission-1', 'submission_read', 'submission_update']);
  });

  it('adds no clause without values', () => {
    const { sql } = FormSubmissionUserPermissions.query(knex).modify('filterByPermissions', []).toKnexQuery().toSQL();

    expect(sql).toBe('select "form_submission_users_vw".* from "form_submission_users_vw"');
  });
});
