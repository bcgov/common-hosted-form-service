const { Model } = require('objection');
const { Timestamps } = require('../mixins');
const stamps = require('../jsonSchema').stamps;
const { likeContains } = require('../utils');

class Role extends Timestamps(Model) {
  static get tableName() {
    return 'role';
  }

  static get relationMappings() {
    const Permission = require('./permission');

    return {
      permissions: {
        relation: Model.ManyToManyRelation,
        modelClass: Permission,
        join: {
          from: 'role.code',
          through: {
            from: 'role_permission.role',
            to: 'role_permission.permission',
          },
          to: 'permission.code',
        },
      },
    };
  }

  static get modifiers() {
    return {
      filterCode(query, value) {
        if (value) {
          // ilike is postgres case insensitive like
          query.where('code', 'ilike', likeContains(value));
        }
      },
      filterDisplay(query, value) {
        if (value) {
          // ilike is postgres case insensitive like
          query.where('display', 'ilike', likeContains(value));
        }
      },
      filterActive(query, value) {
        if (value !== undefined) {
          query.where('active', value);
        }
      },
      orderDefault(builder) {
        builder.orderByRaw('lower("display")');
      },
      classicOnly(builder) {
        builder.where('type', 'classic');
      },
    };
  }

  static get jsonSchema() {
    return {
      type: 'object',
      required: ['code', 'display'],
      properties: {
        code: { type: 'string', minLength: 1, maxLength: 255 },
        display: { type: 'string', minLength: 1, maxLength: 255 },
        active: { type: 'boolean' },
        ...stamps,
      },
      additionalProperties: false,
    };
  }
}

module.exports = Role;
