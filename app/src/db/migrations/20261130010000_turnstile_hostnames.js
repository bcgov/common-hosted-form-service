exports.up = (knex) =>
  knex.schema.alterTable('feature_flag', (table) => {
    table.jsonb('turnstileHostnames');
  });

exports.down = (knex) =>
  knex.schema.alterTable('feature_flag', (table) => {
    table.dropColumn('turnstileHostnames');
  });
