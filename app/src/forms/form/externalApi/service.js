const Problem = require('api-problem');

const _ = require('lodash');
const uuid = require('uuid');
const { ExternalAPIStatuses, Regex } = require('../../common/constants');

const { ExternalAPI, ExternalAPIStatusCode, Form, AdminExternalAPI } = require('../../common/models');

const { isCustomHeaderName, isUrlWithin } = require('../../common/utils');
const { ENCRYPTION_ALGORITHMS } = require('../../../components/encryptionService');

const MINISTRY = new RegExp(Regex.MINISTRY);

// The fields a request sets. The rest come from the route or the server.
const REQUEST_FIELDS = ['name', 'endpointUrl', 'sendApiKey', 'apiKeyHeader', 'apiKey', 'sendUserToken', 'userTokenHeader', 'userTokenBearer', 'sendUserInfo'];

const service = {
  // -----------------------------------------------------------------------------
  // External API
  // -----------------------------------------------------------------------------

  listExternalAPIs: (formId) => {
    return ExternalAPI.query().modify('filterFormId', formId);
  },

  listExternalAPIAlgorithms: () => {
    return Object.values(ENCRYPTION_ALGORITHMS).map((x) => ({
      code: x,
      display: x,
    }));
  },

  listExternalAPIStatusCodes: () => {
    return ExternalAPIStatusCode.query();
  },

  validateExternalAPI: (data) => {
    if (!data) {
      throw new Problem(422, `'externalAPI record' cannot be empty.`);
    }
    if (data.sendApiKey) {
      if (!data.apiKeyHeader || !data.apiKey) {
        throw new Problem(422, `'apiKeyHeader' and 'apiKey' are required when 'sendApiKey' is true.`);
      }
      if (!isCustomHeaderName(data.apiKeyHeader)) {
        throw new Problem(422, `'apiKeyHeader' must be a valid header name that is not reserved.`);
      }
    }
    if (data.sendUserToken) {
      if (!data.userTokenHeader) {
        throw new Problem(422, `'userTokenHeader' is required when 'sendUserToken' is true.`);
      }
      if (!isCustomHeaderName(data.userTokenHeader)) {
        throw new Problem(422, `'userTokenHeader' must be a valid header name that is not reserved.`);
      }
    }
    if (typeof data.endpointUrl !== 'string' || !(data.endpointUrl.startsWith('https://') || data.endpointUrl.startsWith('http://'))) {
      throw new Problem(422, `'endpointUrl' is required and must start with 'http://' or 'https://'`);
    }
    const url = URL.parse(data.endpointUrl);
    if (!url || url.username || url.password) {
      throw new Problem(422, `'endpointUrl' must be a valid URL with no username or password.`);
    }
  },

  checkAllowSendUserToken: (data, allowSendUserToken) => {
    if (!data) {
      throw new Problem(422, `'externalAPI record' cannot be empty.`);
    }

    if (data.sendUserToken && !allowSendUserToken) {
      throw new Problem(422, 'Sending User Token has not been authorized for this External API.');
    }
    if (!allowSendUserToken) {
      // make sure all user token fields are cleared out...
      data.allowSendUserToken = false;
      data.sendUserToken = false;
      data.userTokenHeader = null;
      data.userTokenBearer = false;
    }
  },

  // Approves a submitted record if an approved record of the same ministry has
  // its url, or one above it. A form with no ministry uses its own records. A
  // record that can send user tokens waits for an administrator.
  _approveKnownUrl: async (externalAPIId, trx) => {
    const record = await ExternalAPI.query(trx).findById(externalAPIId);
    if (record.code !== ExternalAPIStatuses.SUBMITTED || record.allowSendUserToken) {
      return;
    }
    const { ministry } = await Form.query(trx).findById(record.formId);
    const scope = MINISTRY.test(ministry) ? { ministry } : { formId: record.formId };
    const approved = await AdminExternalAPI.query(trx)
      .select('endpointUrl')
      .where({ ...scope, code: ExternalAPIStatuses.APPROVED });
    if (approved.some((api) => isUrlWithin(api.endpointUrl, record.endpointUrl))) {
      await ExternalAPI.query(trx).patch({ code: ExternalAPIStatuses.APPROVED }).where('id', externalAPIId);
    }
  },

  createExternalAPI: async (formId, data, currentUser) => {
    service.validateExternalAPI(data);

    const record = {
      ..._.pick(data, REQUEST_FIELDS),
      id: uuid.v4(),
      formId: formId,
      // always create as SUBMITTED.
      code: ExternalAPIStatuses.SUBMITTED,
      createdBy: currentUser.usernameIdp,
    };
    // ensure that new records don't send user tokens.
    service.checkAllowSendUserToken(record, false);
    let trx;
    try {
      trx = await ExternalAPI.startTransaction();
      await ExternalAPI.query(trx).insert(record);
      await service._approveKnownUrl(record.id, trx);
      await trx.commit();
      return ExternalAPI.query().findById(record.id);
    } catch (err) {
      if (trx) await trx.rollback();
      throw err;
    }
  },

  updateExternalAPI: async (formId, externalAPIId, data, currentUser) => {
    service.validateExternalAPI(data);

    let trx;
    try {
      trx = await ExternalAPI.startTransaction();
      // Lock the row so its status stays current until the commit.
      const existing = await ExternalAPI.query(trx).modify('findByIdAndFormId', externalAPIId, formId).first().forUpdate().throwIfNotFound();

      const record = {
        ..._.pick(data, REQUEST_FIELDS),
        formId: formId,
        // let's use a different method for the administrators to update status code and allow send user token
        // this method should not change the status code
        code: existing.code,
        allowSendUserToken: existing.allowSendUserToken,
        updatedBy: currentUser.usernameIdp,
      };
      if (existing.endpointUrl.split('?')[0] !== record.endpointUrl.split('?')[0]) {
        // url changed, so save as SUBMITTED.
        record.code = ExternalAPIStatuses.SUBMITTED;
      }
      service.checkAllowSendUserToken(record, existing.allowSendUserToken);
      await ExternalAPI.query(trx).modify('findByIdAndFormId', externalAPIId, formId).update(record);
      await service._approveKnownUrl(externalAPIId, trx);
      await trx.commit();
      return ExternalAPI.query().findById(externalAPIId);
    } catch (err) {
      if (trx) await trx.rollback();
      throw err;
    }
  },

  deleteExternalAPI: async (formId, externalAPIId) => {
    await ExternalAPI.query().modify('findByIdAndFormId', externalAPIId, formId).first().throwIfNotFound();
    await ExternalAPI.query().deleteById(externalAPIId);
  },

  readExternalAPI: (externalAPIId) => {
    return ExternalAPI.query().findById(externalAPIId);
  },
};

module.exports = service;
