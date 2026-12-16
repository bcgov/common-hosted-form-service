const Knex = require('knex');

const { UserFormAccess } = require('../../../../../../src/forms/common/models');

// Builds SQL only; no connection.
const knex = Knex({ client: 'pg' });

afterAll(async () => {
  await knex.destroy();
});

const toSql = (modify) => modify(UserFormAccess.query(knex)).toKnexQuery().toSQL();

describe('filterByAccess', () => {
  it('passes idps, roles and permissions as bindings', () => {
    const { sql, bindings } = toSql((q) => q.modify('filterByAccess', ['idir'], ['owner', 'team_manager'], ['form_read']));

    expect(sql).toBe(
      'select "user_form_access_vw".* from "user_form_access_vw" where ' +
        '((\'{}\'::varchar[] = "roles" and (? = ANY("idps"))) or ' +
        '(array_length("roles", 1) > 0 and (? = ANY("roles") or ? = ANY("roles"))) or ' +
        '(array_length("permissions", 1) > 0 and (? = ANY("permissions"))))'
    );
    expect(bindings).toEqual(['idir', 'owner', 'team_manager', 'form_read']);
  });

  it('accepts a single value as a string', () => {
    const { sql, bindings } = toSql((q) => q.modify('filterByAccess', undefined, 'owner'));

    expect(sql).toBe('select "user_form_access_vw".* from "user_form_access_vw" where ((array_length("roles", 1) > 0 and (? = ANY("roles"))))');
    expect(bindings).toEqual(['owner']);
  });

  it('keeps bindings in order with other filters', () => {
    const { bindings } = toSql((q) => q.modify('filterFormId', 'form-1').modify('filterByAccess', undefined, ['owner']).modify('filterActive', true));

    expect(bindings).toEqual(['form-1', 'owner', true]);
  });

  it('uses no bindings for wildcards', () => {
    const { sql, bindings } = toSql((q) => q.modify('filterByAccess', '*', '*', '*'));

    expect(sql).toBe(
      'select "user_form_access_vw".* from "user_form_access_vw" where ' +
        '((\'{}\'::varchar[] = "roles" and (array_length("idps", 1) > 0)) or ' +
        'array_length("roles", 1) > 0 or ' +
        'array_length("permissions", 1) > 0)'
    );
    expect(bindings).toEqual([]);
  });

  it('adds no clause without values', () => {
    const { sql, bindings } = toSql((q) => q.modify('filterByAccess', undefined, '', []));

    expect(sql).toBe('select "user_form_access_vw".* from "user_form_access_vw"');
    expect(bindings).toEqual([]);
  });
});
