const { Model } = require('objection');

const utils = require('../utils');

class UserFormAccess extends Model {
  static get tableName() {
    return 'user_form_access_vw';
  }

  static get modifiers() {
    return {
      filterUserId(query, value) {
        if (value) {
          query.where('userId', value);
        }
      },
      filterIdpUserId(query, value) {
        if (value) {
          query.where('idpUserId', value);
        }
      },
      filterUsername(query, value) {
        if (value) {
          query.where('username', 'ilike', utils.likeContains(value));
        }
      },
      filterFullName(query, value) {
        if (value) {
          query.where('fullName', 'ilike', utils.likeContains(value));
        }
      },
      filterFirstName(query, value) {
        if (value) {
          query.where('firstName', 'ilike', utils.likeContains(value));
        }
      },
      filterLastName(query, value) {
        if (value) {
          query.where('lastName', 'ilike', utils.likeContains(value));
        }
      },
      filterEmail(query, value) {
        if (value) {
          query.where('email', 'ilike', utils.likeContains(value));
        }
      },
      filterEmailExact(query, value) {
        if (value) {
          query.whereRaw('lower("email") = lower(?)', [value]);
        }
      },
      filterFormId(query, value) {
        if (value) {
          query.where('formId', value);
        }
      },
      filterFormName(query, value) {
        if (value) {
          query.where('formName', 'ilike', utils.likeContains(value));
        }
      },
      filterActive(query, value) {
        if (value !== undefined) {
          query.where('active', value);
        }
      },
      filterHasRole(query) {
        query.whereRaw(utils.nonEmptyArray('roles').sql);
      },
      filterByAccess(query, idps, roles, permissions) {
        const clauses = [];

        const idpValues = utils.toArray(idps);
        if (idpValues.length) {
          const idpMatch = utils.isWildcard(idpValues) ? utils.nonEmptyArray('idps') : utils.inArrayClause('idps', idpValues);
          clauses.push({ sql: `('{}'::varchar[] = "roles" and (${idpMatch.sql}))`, bindings: idpMatch.bindings });
        }

        for (const [column, values] of [
          ['roles', roles],
          ['permissions', permissions],
        ]) {
          const columnValues = utils.toArray(values);
          if (columnValues.length) {
            clauses.push(utils.anyInArray(column, columnValues));
          }
        }

        if (clauses.length) {
          query.whereRaw(
            `(${clauses.map((c) => c.sql).join(' or ')})`,
            clauses.flatMap((c) => c.bindings)
          );
        }
      },
      filterTenantId(query, value) {
        if (value) {
          query.where('tenantId', value);
        }
      },
      // Restricts to forms with no tenant association. Note this is NOT the inverse of
      // filterTenantId, which is a deliberate no-op when given no tenant — use this when
      // "no tenant selected" must mean "personal forms only" rather than "all forms".
      filterNoTenant(query) {
        query.whereNull('tenantId');
      },
      orderFormNameAscending(builder) {
        builder.orderByRaw('lower("formName")');
      },
      orderLastFirstAscending(builder) {
        builder.orderByRaw('lower("lastName"), lower("firstName")');
      },
      orderDefault(builder) {
        builder.orderByRaw('lower("lastName"), lower("firstName"), lower("formName")');
      },
    };
  }
}

module.exports = UserFormAccess;
