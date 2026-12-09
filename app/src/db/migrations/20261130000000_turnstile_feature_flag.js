const uuid = require('uuid');

const CODE = 'turnstile';

exports.up = async function (knex) {
  await knex.schema.alterTable('feature_flag', (table) => {
    table.string('mode', 32).notNullable().defaultTo('allowlist');
  });

  await knex('feature_flag').insert({
    id: uuid.v4(),
    code: CODE,
    name: 'Turnstile',
    description: 'Bot verification for eligible Public and Basic BCeID forms. Listed forms and tenants are exempt.',
    allowAll: true,
    mode: 'denylist',
    createdBy: 'feature_flag_seed_migration',
  });
};

exports.down = async function (knex) {
  const flag = await knex('feature_flag').where('code', CODE).first('id');
  if (flag) {
    await knex('feature_flag_form').where('featureFlagId', flag.id).del();
    await knex('feature_flag_tenant').where('featureFlagId', flag.id).del();
    await knex('feature_flag').where('id', flag.id).del();
  }

  await knex.schema.alterTable('feature_flag', (table) => {
    table.dropColumn('mode');
  });
};
