const uuid = require('uuid');

const CODE = 'turnstile';

exports.up = function (knex) {
  return knex('feature_flag').insert({
    id: uuid.v4(),
    code: CODE,
    name: 'Turnstile',
    description: 'Bot verification for eligible hosted forms.',
    allowAll: true,
    createdBy: 'feature_flag_seed_migration',
  });
};

exports.down = function (knex) {
  return knex('feature_flag').where('code', CODE).del();
};
