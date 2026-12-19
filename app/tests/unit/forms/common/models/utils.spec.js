const Knex = require('knex');

const { FormSubmission } = require('../../../../../src/forms/common/models');
const {
  toArray,
  inArrayClause,
  inArrayFilter,
  isWildcard,
  escapeLike,
  likeContains,
  nonEmptyArray,
  anyInArray,
  submissionDataField,
} = require('../../../../../src/forms/common/models/utils');

// Builds SQL only; no connection.
const knex = Knex({ client: 'pg' });

afterAll(async () => {
  await knex.destroy();
});

describe('Test Model Utils toArray function', () => {
  it('should return blank array if nothing specified', () => {
    expect(toArray()).toEqual([]);
    expect(toArray(undefined)).toEqual([]);
    expect(toArray(null)).toEqual([]);
    expect(toArray(false)).toEqual([]);
  });

  it('should return an array if one is specified', () => {
    const arr = ['1', '2', '3'];
    expect(toArray(arr)).toEqual(arr);
  });

  it('should return an array with trimmed blank values', () => {
    const arr = ['1', '', '3', '   ', '4'];
    expect(toArray(arr)).toEqual(['1', '3', '4']);
  });

  it('should convert to an array', () => {
    expect(toArray('hello')).toEqual(['hello']);
  });
});

describe('Test Model Utils inArrayClause function', () => {
  it('should return the desired clause for a single values', () => {
    const col = 'user';
    const vals = ['1'];
    expect(inArrayClause(col, vals)).toEqual({ sql: '? = ANY("user")', bindings: ['1'] });
  });

  it('should return the desired clause for multiple values joined with OR', () => {
    const col = 'user';
    const vals = ['1', '2', '3'];
    expect(inArrayClause(col, vals)).toEqual({ sql: '? = ANY("user") or ? = ANY("user") or ? = ANY("user")', bindings: ['1', '2', '3'] });
  });

  it('should return a blank clause for a blank array', () => {
    const col = 'user';
    const vals = [];
    expect(inArrayClause(col, vals)).toEqual({ sql: '', bindings: [] });
  });
});

describe('Test Model Utils inArrayFilter function', () => {
  it('should return the desired clause for multiple values joined with OR', () => {
    const col = 'user';
    const vals = ['1', '2', '3'];
    expect(inArrayFilter(col, vals)).toEqual({
      sql: '(array_length("user", 1) > 0 and (? = ANY("user") or ? = ANY("user") or ? = ANY("user")))',
      bindings: ['1', '2', '3'],
    });
  });
});

describe('Test Model Utils isWildcard function', () => {
  it('should match a single asterisk only', () => {
    expect(isWildcard(['*'])).toBe(true);
    expect(isWildcard(['*', 'owner'])).toBe(false);
    expect(isWildcard(['owner'])).toBe(false);
    expect(isWildcard([])).toBe(false);
  });
});

describe('Test Model Utils escapeLike function', () => {
  it('should escape the LIKE wildcards and the escape character', () => {
    expect(escapeLike('a%b_c\\d')).toBe('a\\%b\\_c\\\\d');
  });

  it('should leave other text as is', () => {
    expect(escapeLike("O'Brien *")).toBe("O'Brien *");
    expect(escapeLike(12)).toBe('12');
  });
});

describe('Test Model Utils likeContains function', () => {
  it('should match the escaped value anywhere', () => {
    expect(likeContains('50%')).toBe('%50\\%%');
  });
});

describe('Test Model Utils nonEmptyArray function', () => {
  it('should match any non-empty array', () => {
    expect(nonEmptyArray('idps')).toEqual({ sql: 'array_length("idps", 1) > 0', bindings: [] });
  });
});

describe('Test Model Utils anyInArray function', () => {
  it('should match any non-empty array for a wildcard', () => {
    expect(anyInArray('roles', ['*'])).toEqual({ sql: 'array_length("roles", 1) > 0', bindings: [] });
  });

  it('should match the given values otherwise', () => {
    expect(anyInArray('roles', ['owner', 'team_manager'])).toEqual({
      sql: '(array_length("roles", 1) > 0 and (? = ANY("roles") or ? = ANY("roles")))',
      bindings: ['owner', 'team_manager'],
    });
  });
});

describe('Test Model Utils submissionDataField function', () => {
  const toSql = (field) => FormSubmission.query(knex).select(submissionDataField(field)).toKnexQuery().toSQL();

  it('should select a top-level key from the submission data', () => {
    const { sql, bindings } = toSql('firstName');

    expect(sql).toBe('select "submission"#>?::text[] as "firstName" from "form_submission"');
    expect(bindings).toEqual([['data', 'firstName']]);
  });

  it('should select a key path from the submission data', () => {
    const { sql, bindings } = toSql('address.city');

    expect(sql).toBe('select "submission"#>?::text[] as "city" from "form_submission"');
    expect(bindings).toEqual([['data', 'address', 'city']]);
  });

  it('should keep numeric keys as path elements', () => {
    const { sql, bindings } = toSql('items.0.name');

    expect(sql).toBe('select "submission"#>?::text[] as "name" from "form_submission"');
    expect(bindings).toEqual([['data', 'items', '0', 'name']]);
  });
});
