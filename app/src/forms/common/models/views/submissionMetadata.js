const { Model } = require('objection');
const { likeContains } = require('../utils');

class SubmissionMetadata extends Model {
  static get tableName() {
    return 'submissions_vw';
  }

  static get modifiers() {
    return {
      filterSubmissionId(query, value) {
        if (value) {
          query.where('submissionId', value);
        }
      },
      filterConfirmationId(query, value) {
        if (value) {
          query.where('confirmationId', value);
        }
      },
      filterformSubmissionStatusCode(query, value) {
        if (value) {
          query.whereNot('formSubmissionStatusCode', null);
        }
      },

      filterDraft(query, value) {
        if (value !== undefined) {
          query.where('draft', value);
        }
      },
      filterDeleted(query, value) {
        if (value !== undefined) {
          query.where('deleted', value);
        }
      },
      filterCreatedBy(query, value) {
        if (value) {
          query.where('createdBy', 'ilike', likeContains(value));
        }
      },
      filterFormId(query, value) {
        if (value) {
          query.where('formId', value);
        }
      },
      filterFormName(query, value) {
        if (value) {
          query.where('formName', 'ilike', likeContains(value));
        }
      },
      filterFormVersionId(query, value) {
        if (value) {
          query.where('formVersionId', value);
        }
      },
      filterVersion(query, value) {
        if (value) {
          query.where('version', value);
        }
      },
      filterAssignedToUserId(query, shouldFilter, userId) {
        if (shouldFilter && userId) {
          query.where('formSubmissionAssignedToUserId', userId);
        }
      },
      orderDefault(builder, pagination, params) {
        if (!pagination) {
          builder.orderBy('createdAt', 'DESC');
        } else {
          let orderBy = params?.sortBy.column;
          let orderDirection = params?.sortBy.order;
          if (orderBy && orderDirection) {
            builder.orderBy(orderBy, orderDirection);
          }
        }
      },
      filterCreatedAt(query, minDate, maxDate) {
        if (minDate && maxDate) {
          query.whereBetween('createdAt', [minDate, maxDate]);
        } else if (minDate) {
          query.where('createdAt', '>=', minDate);
        } else if (maxDate) {
          query.where('createdAt', '<=', maxDate);
        }
      },
    };
  }
}

module.exports = SubmissionMetadata;
