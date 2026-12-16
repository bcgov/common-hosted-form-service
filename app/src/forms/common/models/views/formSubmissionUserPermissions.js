const { Model } = require('objection');

const utils = require('../utils');

class FormSubmissionUserPermissions extends Model {
  static get tableName() {
    return 'form_submission_users_vw';
  }

  static get modifiers() {
    return {
      filterSubmissionId(query, value) {
        if (value) {
          query.where('formSubmissionId', value);
        }
      },
      filterUserId(query, value) {
        if (value) {
          query.where('userId', value);
        }
      },
      filterByPermissions(query, permissions) {
        const values = utils.toArray(permissions);
        if (values.length) {
          const filter = utils.inArrayFilter('permissions', values);
          query.whereRaw(`(${filter.sql})`, filter.bindings);
        }
      },
    };
  }
}

module.exports = FormSubmissionUserPermissions;
