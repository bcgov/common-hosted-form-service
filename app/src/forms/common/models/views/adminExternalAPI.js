const { Model } = require('objection');
const { likeContains } = require('../utils');

class AdminExternalAPI extends Model {
  static get tableName() {
    return 'external_api_vw';
  }

  static get modifiers() {
    return {
      filterMinistry(query, value) {
        if (value) {
          query.where('ministry', value);
        }
      },
      filterFormName(query, value) {
        if (value) {
          query.where('formName', 'ilike', likeContains(value));
        }
      },
      filterName(query, value) {
        if (value) {
          query.where('name', 'ilike', likeContains(value));
        }
      },
      filterDisplay(query, value) {
        if (value) {
          query.where('display', value);
        }
      },
      orderDefault(builder) {
        builder.orderByRaw('lower("ministry"), lower("formName"), lower("name")');
      },
    };
  }
}

module.exports = AdminExternalAPI;
