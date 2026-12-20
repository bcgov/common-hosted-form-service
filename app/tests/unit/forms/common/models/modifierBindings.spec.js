const Knex = require('knex');

const models = require('../../../../../src/forms/common/models');

// Builds SQL only; no connection.
const knex = Knex({ client: 'pg' });

afterAll(async () => {
  await knex.destroy();
});

const MARKER = "zz'q";

// Takes a column name, covered separately.
const IDENTIFIER_MODIFIERS = new Set(['SubmissionMetadata.orderDefault']);

const modifierCases = Object.entries(models)
  .filter(([, model]) => typeof model?.query === 'function' && model.modifiers)
  .flatMap(([modelName, model]) => Object.keys(model.modifiers).map((name) => [modelName, name, model]))
  .filter(([modelName, name]) => !IDENTIFIER_MODIFIERS.has(`${modelName}.${name}`));

const argumentShapes = (value) => [[value], [value, value, value], [value, false, false], [value, value, false], [false, value]];

const toSql = (model, name, ...args) =>
  model
    .query(knex)
    .modify(name, ...args)
    .toKnexQuery()
    .toSQL();

describe('model modifiers', () => {
  it('covers the model modifiers', () => {
    expect(modifierCases.length).toBeGreaterThan(100);
  });

  it.each(modifierCases)('%s.%s keeps values out of the SQL text', (_modelName, name, model) => {
    for (const value of [MARKER, [MARKER]]) {
      for (const args of argumentShapes(value)) {
        expect(toSql(model, name, ...args).sql).not.toContain('zz');
      }
    }
  });
});

describe('pattern filters', () => {
  const VALUE = 'p%q_r\\s';
  const ESCAPED = 'p\\%q\\_r\\\\s';

  const patternCases = modifierCases.filter(([, name, model]) => argumentShapes(VALUE).some((args) => / i?like /.test(toSql(model, name, ...args).sql)));

  it('covers the pattern filters', () => {
    expect(patternCases.length).toBeGreaterThanOrEqual(20);
  });

  it.each(patternCases)('%s.%s matches wildcards in values literally', (_modelName, name, model) => {
    for (const args of argumentShapes(VALUE)) {
      for (const binding of toSql(model, name, ...args).bindings) {
        if (typeof binding === 'string' && binding !== VALUE && binding.includes('q')) {
          expect(binding).toContain(ESCAPED);
        }
      }
    }
  });
});

describe('exact case-insensitive filters', () => {
  const { User, UserFormAccess } = models;

  it.each(['filterFullName', 'filterFirstName', 'filterLastName'])('User.%s ignores case', (name) => {
    expect(toSql(User, name, 'smith').sql).toContain(' ilike ?');
  });

  it.each([
    [User, 'filterUsername', 'select "user".* from "user" where lower("username") = lower(?)'],
    [User, 'filterEmail', 'select "user".* from "user" where lower("email") = lower(?)'],
  ])('%p.%s compares whole values', (model, name, expected) => {
    const { sql, bindings } = toSql(model, name, 'A%b', true, false);
    expect(sql).toBe(expected);
    expect(bindings).toEqual(['A%b']);
  });

  it('UserFormAccess.filterEmailExact compares whole values', () => {
    const { sql, bindings } = toSql(UserFormAccess, 'filterEmailExact', 'A%b');
    expect(sql).toBe('select "user_form_access_vw".* from "user_form_access_vw" where lower("email") = lower(?)');
    expect(bindings).toEqual(['A%b']);
  });
});

describe('User.selectProfile', () => {
  it('selects the profile fields', () => {
    expect(toSql(models.User, 'selectProfile').sql).toBe('select "id", "username", "fullName", "email", "idpCode" from "user"');
  });
});

describe('UserFormAccess.filterHasRole', () => {
  it('needs at least one role next to any other filter', () => {
    const { sql, bindings } = models.UserFormAccess.query(knex).modify('filterByAccess', undefined, 'r', 'p').modify('filterHasRole').toKnexQuery().toSQL();
    expect(sql).toMatch(/ where \(.*\) and array_length\("roles", 1\) > 0$/);
    expect(bindings).toEqual(['r', 'p']);
  });
});

describe('ExternalAPI.findByFormIdAndName', () => {
  const { ExternalAPI } = models;

  it('filters on both columns', () => {
    const { sql, bindings } = toSql(ExternalAPI, 'findByFormIdAndName', 'f', 'n');
    expect(sql).toBe('select "external_api".* from "external_api" where "name" = ? and "formId" = ?');
    expect(bindings).toEqual(['n', 'f']);
  });

  it('matches a missing value as null', () => {
    const { sql, bindings } = toSql(ExternalAPI, 'findByFormIdAndName', undefined, 'n');
    expect(sql).toBe('select "external_api".* from "external_api" where "name" = ? and "formId" is null');
    expect(bindings).toEqual(['n']);
  });
});

describe('SubmissionMetadata.orderDefault', () => {
  const { SubmissionMetadata } = models;
  const orderBy = (column, order) => toSql(SubmissionMetadata, 'orderDefault', true, { sortBy: { column, order } });

  it('quotes the sort column as an identifier', () => {
    const { sql, bindings } = orderBy(MARKER, 'asc');
    expect(sql).toBe(`select "submissions_vw".* from "submissions_vw" order by "zz'q" asc`);
    expect(bindings).toEqual([]);
  });

  it('doubles double quotes in the sort column', () => {
    expect(orderBy('a"b', 'asc').sql).toBe('select "submissions_vw".* from "submissions_vw" order by "a""b" asc');
  });

  it('keeps desc', () => {
    expect(orderBy('createdAt', 'desc').sql).toBe('select "submissions_vw".* from "submissions_vw" order by "createdAt" desc');
  });

  it('uses asc for any other direction', () => {
    expect(orderBy('createdAt', MARKER).sql).toBe('select "submissions_vw".* from "submissions_vw" order by "createdAt" asc');
  });
});
