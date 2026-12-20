const { Model } = require('objection');
const { Timestamps } = require('../mixins');
const { Regex } = require('../../constants');
const stamps = require('../jsonSchema').stamps;
const { likeContains } = require('../utils');

class User extends Timestamps(Model) {
  static get tableName() {
    return 'user';
  }

  static get relationMappings() {
    const IdentityProvider = require('./identityProvider');

    return {
      identityProvider: {
        relation: Model.BelongsToOneRelation,
        modelClass: IdentityProvider,
        join: {
          from: 'user.idpCode',
          to: 'identity_provider.code',
        },
      },
    };
  }

  static get modifiers() {
    return {
      filterIdpUserId(query, value) {
        if (value) {
          query.where('idpUserId', value);
        }
      },
      filterKeycloakId(query, value) {
        if (value) {
          query.where('keycloakId', value);
        }
      },
      filterIdpCode(query, value) {
        if (value) {
          query.where('idpCode', value);
        }
      },
      filterIdpCodes(query, values) {
        if (values && values.length) {
          query.whereIn('idpCode', values);
        }
      },
      filterUsername(query, value, exact = false, caseSensitive = true) {
        if (value) {
          if (exact && caseSensitive) query.where('username', value);
          else if (exact && !caseSensitive) query.whereRaw('lower("username") = lower(?)', [value]);
          else if (!exact && caseSensitive) query.where('username', 'like', likeContains(value));
          // ilike is postgres case insensitive like
          else query.where('username', 'ilike', likeContains(value));
        }
      },
      filterFirstName(query, value) {
        if (value) {
          // ilike is postgres case insensitive like
          query.where('firstName', 'ilike', likeContains(value));
        }
      },
      filterLastName(query, value) {
        if (value) {
          // ilike is postgres case insensitive like
          query.where('lastName', 'ilike', likeContains(value));
        }
      },
      filterFullName(query, value) {
        if (value) {
          // ilike is postgres case insensitive like
          query.where('fullName', 'ilike', likeContains(value));
        }
      },
      filterEmail(query, value, exact = false, caseSensitive = true) {
        if (value) {
          if (exact && caseSensitive) query.where('email', value);
          else if (exact && !caseSensitive) query.whereRaw('lower("email") = lower(?)', [value]);
          else if (!exact && caseSensitive) query.where('email', 'like', likeContains(value));
          // ilike is postgres case insensitive like
          else query.where('email', 'ilike', likeContains(value));
        }
      },
      filterSearch(query, value) {
        // use this field 'search' to OR across many fields
        // must be written as subquery function to force parentheses grouping
        if (value) {
          const pattern = likeContains(value);
          query.where((subquery) => {
            subquery.where('username', 'ilike', pattern).orWhere('fullName', 'ilike', pattern).orWhere('email', 'ilike', pattern);
          });
        }
      },
      filterStale(query, value) {
        if (value !== undefined) {
          query.where('stale', value);
        }
      },
      safeSelect(query) {
        query.select('id', 'idpUserId', 'keycloakId', 'idpCode', 'stale');
      },
      selectProfile(query) {
        query.select('id', 'username', 'fullName', 'email', 'idpCode');
      },
      orderLastFirstAscending(builder) {
        builder.orderByRaw('lower("lastName"), lower("firstName")');
      },
    };
  }

  static get jsonSchema() {
    return {
      type: 'object',
      required: ['keycloakId'],
      properties: {
        id: { type: 'string', pattern: Regex.UUID },
        idpUserId: { type: 'string', maxLength: 255 },
        keycloakId: { type: 'string', maxLength: 255 },
        username: { type: ['string', 'null'], maxLength: 255 },
        firstName: { type: ['string', 'null'], maxLength: 255 },
        lastName: { type: ['string', 'null'], maxLength: 255 },
        fullName: { type: ['string', 'null'], maxLength: 255 },
        email: { type: ['string', 'null'], maxLength: 255 },
        idpCode: { type: ['string', 'null'], maxLength: 255 },
        stale: { type: 'boolean' },
        ...stamps,
      },
      additionalProperties: false,
    };
  }
}

module.exports = User;
