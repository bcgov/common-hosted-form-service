const Knex = require('knex');
const { Model } = require('objection');

const { FormSubmission, FormSubmissionUserPermissions, UserFormAccess } = require('../../../../../src/forms/common/models');
const { inArrayClause, submissionDataField } = require('../../../../../src/forms/common/models/utils');
const formService = require('../../../../../src/forms/form/service');

// Builds SQL only; no connection.
const knex = Knex({ client: 'pg' });
Model.knex(knex);

afterAll(async () => {
  await knex.destroy();
});

describe('filter values with quotes', () => {
  it('inArrayClause binds them', () => {
    expect(inArrayClause('roles', ["O'Brien", 'say "hi"'])).toEqual({ sql: '? = ANY("roles") or ? = ANY("roles")', bindings: ["O'Brien", 'say "hi"'] });
  });

  it('filterByAccess binds them', () => {
    const { sql, bindings } = UserFormAccess.query(knex).modify('filterByAccess', ["Ann's idp"], ["O'Brien"], ["reader's"]).toKnexQuery().toSQL();

    expect(sql).toBe(
      'select "user_form_access_vw".* from "user_form_access_vw" where ' +
        '((\'{}\'::varchar[] = "roles" and (? = ANY("idps"))) or ' +
        '(array_length("roles", 1) > 0 and (? = ANY("roles"))) or ' +
        '(array_length("permissions", 1) > 0 and (? = ANY("permissions"))))'
    );
    expect(bindings).toEqual(["Ann's idp", "O'Brien", "reader's"]);
  });

  it('filterByPermissions binds them', () => {
    const { sql, bindings } = FormSubmissionUserPermissions.query(knex).modify('filterByPermissions', ["reader's"]).toKnexQuery().toSQL();

    expect(sql).toBe('select "form_submission_users_vw".* from "form_submission_users_vw" where ((array_length("permissions", 1) > 0 and (? = ANY("permissions"))))');
    expect(bindings).toEqual(["reader's"]);
  });
});

describe('submission data keys with special characters', () => {
  const toSql = (field) => FormSubmission.query(knex).select(submissionDataField(field)).toKnexQuery().toSQL();

  it('binds keys with quotes', () => {
    const { sql, bindings } = toSql("Student's contact");

    expect(sql).toBe('select "submission"#>?::text[] as "Student\'s contact" from "form_submission"');
    expect(bindings).toEqual([['data', "Student's contact"]]);
  });

  it('quotes the alias as an identifier', () => {
    const { sql } = toSql('say "hi"');

    expect(sql).toBe('select "submission"#>?::text[] as "say ""hi""" from "form_submission"');
  });

  it('reads brackets as part of the key', () => {
    const { sql, bindings } = toSql('grid[0].x');

    expect(sql).toBe('select "submission"#>?::text[] as "x" from "form_submission"');
    expect(bindings).toEqual([['data', 'grid[0]', 'x']]);
  });

  it('listSubmissionFields binds keys with quotes', () => {
    const { bindings } = formService.listSubmissionFields('version-1', ["Student's contact"]).toKnexQuery().toSQL();

    expect(bindings).toEqual([['data', "Student's contact"], 'version-1']);
  });
});
