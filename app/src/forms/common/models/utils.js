const { raw } = require('objection');

const toArray = (values) => {
  if (values) {
    return Array.isArray(values) ? values.filter((p) => p && p.trim().length > 0) : [values].filter((p) => p && p.trim().length > 0);
  }
  return [];
};

// Returns { sql, bindings }. column is a fixed column name.
const inArrayClause = (column, values) => {
  return { sql: values.map(() => `? = ANY("${column}")`).join(' or '), bindings: values };
};

const inArrayFilter = (column, values) => {
  const clause = inArrayClause(column, values);
  return { sql: `(array_length("${column}", 1) > 0 and (${clause.sql}))`, bindings: clause.bindings };
};

// Escapes the LIKE wildcards in a value so it matches literally.
const escapeLike = (value) => String(value).replaceAll(/[\\%_]/g, String.raw`\$&`);

// Pattern that matches values containing `value`.
const likeContains = (value) => `%${escapeLike(value)}%`;

const isWildcard = (values) => values.length === 1 && values[0] === '*';

const nonEmptyArray = (column) => {
  return { sql: `array_length("${column}", 1) > 0`, bindings: [] };
};

const anyInArray = (column, values) => {
  return isWildcard(values) ? nonEmptyArray(column) : inArrayFilter(column, values);
};

// Selects submission.data at a dotted key path, aliased to the last key.
const submissionDataField = (field) => {
  const keys = field.split('.');
  return raw('??#>?::text[] as ??', ['submission', ['data', ...keys], keys.at(-1)]);
};

const tableNames = (models) => {
  return Object.values(models).map((model) => model.tableName);
};

module.exports = {
  toArray,
  inArrayClause,
  inArrayFilter,
  isWildcard,
  escapeLike,
  likeContains,
  nonEmptyArray,
  anyInArray,
  submissionDataField,
  tableNames,
};
