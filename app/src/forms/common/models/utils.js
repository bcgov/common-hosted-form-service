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
  nonEmptyArray,
  anyInArray,
  submissionDataField,
  tableNames,
};
