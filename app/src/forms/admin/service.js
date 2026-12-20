const Problem = require('api-problem');
const { ExternalAPIStatuses, Regex } = require('../common/constants');
const { Form, FormVersion, User, UserFormAccess, UserDuplicates, FormComponentsProactiveHelp, AdminExternalAPI, ExternalAPI, ExternalAPIStatusCode } = require('../common/models');
const { isUrlWithin, queryUtils, typeUtils } = require('../common/utils');
const moment = require('moment');
const uuid = require('uuid');

const MINISTRY = new RegExp(Regex.MINISTRY);

const service = {
  //
  // Forms
  //

  /**
   * @function listForms
   * List all the forms in CHEFS
   * @param {Object} params The query params. Specify 'active' bool to control active/deleted
   * @returns {Promise} An objection query promise
   */
  listForms: async (params) => {
    params = queryUtils.defaultActiveOnly(params);
    const query = Form.query()
      .modify('filterActive', params.activeOnly)
      .allowGraph('[identityProviders,versions]')
      .withGraphFetched('identityProviders(orderDefault)')
      .withGraphFetched('versions(selectWithoutSchema, orderVersionDescending)')
      .modify('orderNameAscending');
    if (params.paginationEnabled) {
      return await service._processPagination(query, {
        page: parseInt(params.page),
        itemsPerPage: parseInt(params.itemsPerPage),
        totalItems: params.totalItems,
        search: params.search,
        searchEnabled: params.searchEnabled,
      });
    }
    return query;
  },

  /**
   * @function readVersion
   * Find a form version entry
   * @param {String} formVersionId The version Id
   * @returns {Promise} An objection query promise
   */
  readVersion: (formVersionId) => {
    return FormVersion.query().findById(formVersionId).throwIfNotFound();
  },

  /**
   * @function readForm
   * Find a form entry
   * @param {String} formId The form Id
   * @returns {Promise} An objection query promise
   */
  readForm: async (formId) => {
    return Form.query()
      .findById(formId)
      .withGraphFetched('identityProviders(orderDefault)')
      .withGraphFetched('versions(selectWithoutSchema, orderVersionDescending)')
      .throwIfNotFound();
  },

  /**
   * @function restoreForm
   * Reactivate a soft-deleted form
   * @param {String} formId The form Id
   * @returns {Object} The form entry after the restore
   */
  restoreForm: async (formId) => {
    let trx;
    try {
      const obj = await service.readForm(formId);
      trx = await Form.startTransaction();
      const upd = {
        active: true,
        updatedBy: 'ADMIN',
      };

      await Form.query(trx).patchAndFetchById(formId, upd);

      await trx.commit();
      const result = await service.readForm(obj.id);
      return result;
    } catch (err) {
      if (trx) await trx.rollback();
      throw err;
    }
  },

  //
  // Users
  //

  /**
   * @function getUsers
   * Search for users
   * @param {Object} params The query parameters
   * @returns {Promise} An objection query promise
   */
  getUsers: async (params) => {
    const query = User.query()
      .modify('filterUsername', params.username)
      .modify('filterFirstName', params.firstName)
      .modify('filterLastName', params.lastName)
      .modify('filterEmail', params.email)
      .modify('orderLastFirstAscending');
    if (params.paginationEnabled) {
      return await service._processPagination(query, {
        page: parseInt(params.page),
        itemsPerPage: parseInt(params.itemsPerPage),
        totalItems: params.totalItems,
        search: params.search,
        searchEnabled: params.searchEnabled,
      });
    }
    return query;
  },

  getDuplicateUsers: () => UserDuplicates.query().modify('filterResolved', false).modify('orderDefault'),

  /**
   * @function getFormUserRoles
   * For the given form, return users that have roles for that form
   * @param {String} formId The form ID
   * @returns {Promise} An objection query promise
   */
  getFormUserRoles: async (formId) => {
    const formAccess = await UserFormAccess.query().modify('filterFormId', formId).modify('orderDefault');
    return (
      formAccess
        // grab all users that have roles on this form
        .filter((fa) => fa.roles.length)
        // do a quick transform into a simple structure.
        .map((fa) => ({
          userId: fa.userId,
          idpUserId: fa.idpUserId,
          username: fa.username,
          email: fa.email,
          roles: fa.roles,
        }))
    );
  },

  //
  // APIs
  //

  /**
   * @function getExternalAPIs
   * Search for External APIs
   * @param {Object} params The query parameters
   * @returns {Promise} An objection query promise
   */
  getExternalAPIs: async (params) => {
    const query = AdminExternalAPI.query()
      .modify('filterMinistry', params.ministry)
      .modify('filterFormName', params.formName)
      .modify('filterName', params.name)
      .modify('filterDisplay', params.display)
      .modify('orderDefault');
    if (params.paginationEnabled) {
      return await service._processPagination(query, {
        page: parseInt(params.page),
        itemsPerPage: parseInt(params.itemsPerPage),
        totalItems: params.totalItems,
        search: params.search,
        searchEnabled: params.searchEnabled,
      });
    }
    return query;
  },
  updateExternalAPI: async (id, data) => {
    // admins only change the status code and allow send user token
    const upd = {
      code: data.code,
      allowSendUserToken: data.allowSendUserToken,
      updatedBy: 'ADMIN',
    };
    // if we are not allowing sending user token, ensure any user token fields are cleared out
    if (!data.allowSendUserToken) {
      upd['sendUserToken'] = false;
      upd['userTokenHeader'] = null;
      upd['userTokenBearer'] = false;
    }
    let trx;
    try {
      trx = await ExternalAPI.startTransaction();
      const existing = await ExternalAPI.query(trx).findById(id).forUpdate().throwIfNotFound();
      const approving = (data.code ?? existing.code) === ExternalAPIStatuses.APPROVED;
      // An approval must name the stored url.
      if (approving && data.endpointUrl !== existing.endpointUrl) {
        throw new Problem(409, { detail: 'This External API has changed. Please reload it and try again.' });
      }
      await ExternalAPI.query(trx).patchAndFetchById(id, upd);
      if (approving) {
        await service._approveMany(existing, trx);
      }
      await trx.commit();
      return ExternalAPI.query().findById(id);
    } catch (err) {
      if (trx) await trx.rollback();
      throw err;
    }
  },
  getExternalAPIStatusCodes: async () => {
    return ExternalAPIStatusCode.query();
  },

  matchDate: (data, search) => {
    return !typeUtils.isBoolean(data) && !typeUtils.isNil(data) && typeUtils.isDate(data) && moment(new Date(data)).format('YYYY-MM-DD hh:mm:ss a').toString().includes(search);
  },
  matchString: (data, search) => {
    return typeUtils.isString(data) && data.toLowerCase().includes(search.toLowerCase());
  },
  matchNum: (data, search) => {
    return (typeUtils.isNil(data) || typeUtils.isBoolean(data) || (typeUtils.isNumeric(data) && typeUtils.isNumeric(search))) && parseFloat(data) === parseFloat(search);
  },

  _processPagination: async (query, { page, itemsPerPage, search, searchEnabled }) => {
    let parsedIsSearchAble = searchEnabled !== undefined ? JSON.parse(searchEnabled) : false;
    let isSearchAble = typeUtils.isBoolean(searchEnabled) ? searchEnabled : parsedIsSearchAble;
    if (isSearchAble) {
      let submissionsData = await query;
      let result = {
        results: [],
        total: 0,
      };
      let searchedData = submissionsData.filter((data) => {
        return Object.keys(data).some((key) => {
          if (key !== 'submissionId' && key !== 'formVersionId' && key !== 'formId') {
            if (!Array.isArray(data[key]) && !typeUtils.isObject(data[key])) {
              //Search for date/time match in properties
              if (service.matchDate(data[key], search)) {
                result.total = result.total + 1;
                return true;
              }
              //Search for string match in properties
              if (service.matchString(data[key], search)) {
                result.total = result.total + 1;
                return true;
              }
              //Search to match numeric values in properties
              if (service.matchNum(data[key], search)) {
                result.total = result.total + 1;
                return true;
              }
            }
            return false;
          }
          return false;
        });
      });
      let start = page * itemsPerPage;
      let end = page * itemsPerPage + itemsPerPage;
      result.results = searchedData.slice(start, end);
      return result;
    } else if (itemsPerPage && parseInt(itemsPerPage) >= 0 && parseInt(page) >= 0) {
      return await query.page(parseInt(page), parseInt(itemsPerPage));
    }
    return await query;
  },
  // Approves the submitted records of the same ministry that have the url of an
  // approved record, or one below it. Records that can send user tokens, and
  // those being saved at the same time, are left for an administrator.
  _approveMany: async (externalAPI, trx) => {
    const { ministry } = await Form.query(trx).findById(externalAPI.formId);
    if (!MINISTRY.test(ministry)) {
      return;
    }
    const idsToApprove = (records) => records.filter((api) => !api.allowSendUserToken && isUrlWithin(externalAPI.endpointUrl, api.endpointUrl)).map((api) => api.id);

    const submitted = await ExternalAPI.query(trx).whereIn('formId', Form.query(trx).select('id').where('ministry', ministry)).where('code', ExternalAPIStatuses.SUBMITTED);
    // Only the matching records are locked, and they are checked again once locked.
    const locked = await ExternalAPI.query(trx).whereIn('id', idsToApprove(submitted)).where('code', ExternalAPIStatuses.SUBMITTED).forUpdate().skipLocked();
    await ExternalAPI.query(trx).patch({ code: ExternalAPIStatuses.APPROVED }).whereIn('id', idsToApprove(locked));
  },

  /**
   * @function createFormComponentsProactiveHelp
   * insert each Form Component Help Info
   * @param {Object} data Form Component Help Info object
   * @returns {Promise} An objection query promise
   */
  createFormComponentsProactiveHelp: async (data) => {
    let trx;
    try {
      trx = await FormComponentsProactiveHelp.startTransaction();

      let id = data && data.componentId;

      let buf, imageType;
      if (data.image !== '') {
        buf = data.image.split(',')[1];
        imageType = data.image.split(';')[0].split(':')[1];
      }

      if (id) {
        await FormComponentsProactiveHelp.query(trx).patchAndFetchById(data.componentId, {
          componentName: data && data.componentName,
          externalLink: data && data.externalLink,
          image: buf,
          imageType: imageType,
          componentImageName: data && data.imageName,
          groupName: data && data.groupName,
          isLinkEnabled: data && data.isLinkEnabled,
          description: data && data.description,
          publishStatus: data && data.status,
          createdBy: 'ADMIN',
        });
      } else {
        const obj = {};
        id = uuid.v4();
        obj.id = id;
        obj.componentName = data && data.componentName;
        obj.externalLink = data && data.externalLink;
        obj.image = buf;
        obj.componentImageName = data && data.imageName;
        (obj.imageType = imageType), (obj.groupName = data && data.groupName);
        obj.isLinkEnabled = data && data.isLinkEnabled;
        obj.description = data && data.description;
        obj.publishStatus = data && data.status;
        obj.createdBy = 'ADMIN';
        await FormComponentsProactiveHelp.query(trx).insert(obj);
      }
      await trx.commit();
      return service.readFormComponentsProactiveHelp(id);
    } catch (err) {
      if (trx) await trx.rollback();
      throw err;
    }
  },

  /**
   * @function readFormComponentsProactiveHelp
   * fetch all Components proactive/Help Info
   * @returns {Promise} An objection query promise
   */

  readFormComponentsProactiveHelp: async () => {
    const result = await FormComponentsProactiveHelp.query().modify('selectWithoutImages');
    if (result.length > 0) {
      let filterResult = result.map((item) => {
        return {
          id: item.id,
          status: item.publishStatus,
          componentName: item.componentName,
          externalLink: item.externalLink,
          version: item.version,
          groupName: item.groupName,
          description: item.description,
          isLinkEnabled: item.isLinkEnabled,
          imageName: item.componentImageName,
        };
      });

      return filterResult.reduce(function (r, a) {
        r[a.groupName] = r[a.groupName] || [];
        r[a.groupName].push(a);
        return r;
      }, Object.create(null));
    }
    return {};
  },

  /**
   * @function getFCProactiveHelpImageUrl
   * get form component proactive help image
   * @param {Object} param consist of publishStatus and componentId.
   * @returns {Promise} An objection query promise
   */
  getFCProactiveHelpImageUrl: async (componentId) => {
    let result = [];
    result = await FormComponentsProactiveHelp.query().modify('findByComponentId', componentId);
    let item = result.length > 0 ? result[0] : null;
    let imageUrl = item !== null ? 'data:' + item.imageType + ';' + 'base64' + ',' + item.image : '';
    return { url: imageUrl };
  },

  /**
   * @function updateFormComponentsProactiveHelp
   * update the publish status of each form component information help information
   * @param {Object} param consist of publishStatus and componentId.
   * @returns {Promise} An objection query promise
   */
  updateFormComponentsProactiveHelp: async (param) => {
    let trx;
    try {
      trx = await FormComponentsProactiveHelp.startTransaction();
      await FormComponentsProactiveHelp.query(trx).patchAndFetchById(param.componentId, {
        publishStatus: JSON.parse(param.publishStatus),
        updatedBy: 'ADMIN',
      });
      await trx.commit();
      return await service.readFormComponentsProactiveHelp(param.componentId);
    } catch (err) {
      if (trx) await trx.rollback();
      throw err;
    }
  },

  /**
   * @function listFormComponentsProactiveHelp
   * Search for all form components help information
   * @returns {Promise} An objection query promise
   */
  listFormComponentsProactiveHelp: async () => {
    let result = [];
    result = await FormComponentsProactiveHelp.query().modify('selectWithoutImages');
    if (result.length > 0) {
      let filterResult = result.map((item) => {
        return {
          id: item.id,
          status: item.publishStatus,
          componentName: item.componentName,
          externalLink: item.externalLink,
          version: item.version,
          groupName: item.groupName,
          description: item.description,
          isLinkEnabled: item.isLinkEnabled,
          imageName: item.componentImageName,
        };
      });
      return await filterResult.reduce(function (r, a) {
        r[a.groupName] = r[a.groupName] || [];
        r[a.groupName].push(a);
        return r;
      }, Object.create(null));
    }
    return {};
  },
};

module.exports = service;
