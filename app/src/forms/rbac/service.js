const Problem = require('api-problem');
const uuid = require('uuid');
const { FormMigrationLog, FormRoleUser, FormSubmission, FormSubmissionUser, User, UserFormAccess, UserSubmissions } = require('../common/models');
const { Permissions, Roles } = require('../common/constants');
const { queryUtils } = require('../common/utils');
const authService = require('../auth/service');
const idpService = require('../../components/idpService');
const log = require('../../components/log')(module.filename);
const tenantService = require('../../components/tenantService');

const SHARED_PERMISSIONS = [Permissions.SUBMISSION_READ, Permissions.SUBMISSION_UPDATE];

const _formUsersQuery = (params) => {
  params = queryUtils.defaultActiveOnly(params);
  return UserFormAccess.query()
    .modify('filterUserId', params.userId)
    .modify('filterIdpUserId', params.idpUserId)
    .modify('filterUsername', params.username)
    .modify('filterFullName', params.fullName)
    .modify('filterFirstName', params.firstName)
    .modify('filterLastName', params.lastName)
    .modify('filterEmail', params.email)
    .modify('filterFormId', params.formId)
    .modify('filterFormName', params.formName)
    .modify('filterActive', params.active)
    .modify('filterByAccess', params.idps, params.roles, params.permissions)
    .modify('orderDefault');
};

const service = {
  list: async () => {
    return FormRoleUser.query().allowGraph('[form, userRole, user]').withGraphFetched('[form, userRole, user]').modify('orderCreatedAtDescending');
  },
  create: async (data) => {
    let trx;
    try {
      trx = await FormRoleUser.startTransaction();

      const obj = Object.assign({}, data);
      obj.id = uuid.v4();

      await FormRoleUser.query(trx).insert(obj);
      await trx.commit();
      const result = await service.read(obj.id);
      return result;
    } catch (err) {
      if (trx) await trx.rollback();
      throw err;
    }
  },

  update: async (id, data) => {
    let trx;
    try {
      const obj = await service.read(id);
      trx = await FormRoleUser.startTransaction();

      const update = {
        formId: data.formId,
        role: data.role,
        userId: data.userId,
      };

      await FormRoleUser.query(trx).patchAndFetchById(obj.id, update);
      await trx.commit();
      const result = await service.read(obj.id);
      return result;
    } catch (err) {
      if (trx) await trx.rollback();
      throw err;
    }
  },

  read: async (id) => {
    return FormRoleUser.query().findById(id).allowGraph('[form, userRole, user]').withGraphFetched('[form, userRole, user]').throwIfNotFound();
  },

  readUserRole: async (userId, formId) => {
    return FormRoleUser.query().modify('filterUserId', userId).modify('filterFormId', formId);
  },

  delete: async (id) => {
    return FormRoleUser.query().deleteById(id).throwIfNotFound();
  },

  readUser: async (id) => {
    return User.query().findById(id).throwIfNotFound();
  },

  getCurrentUser: async (currentUser) => {
    const user = Object.assign({}, currentUser);
    return user;
  },

  /**
   * Flags which of the given forms arrived in their tenant by migration.
   *
   * Within a tenant's form list every form is group-controlled, so "this form uses
   * groups" is true of every row and tells the reader nothing. Whether a form was
   * migrated out of classic CHEFS is the distinction that actually varies — those are
   * the ones whose old team roles no longer grant access.
   *
   * One query for the whole page rather than a lookup per form.
   *
   * @param {Array<object>} forms as returned by filterForms
   * @returns {Promise<Array<object>>} the same forms, each with a `migrated` boolean
   */
  _markMigratedForms: async (forms) => {
    const tenanted = forms.filter((f) => f.tenantId);
    if (tenanted.length === 0) return forms.map((f) => ({ ...f, migrated: false }));

    const rows = await FormMigrationLog.query()
      .whereIn(
        'formId',
        tenanted.map((f) => f.formId)
      )
      .distinct('formId');
    const migratedIds = new Set(rows.map((r) => r.formId));

    return forms.map((f) => ({ ...f, migrated: migratedIds.has(f.formId) }));
  },

  getCurrentUserForms: async (currentUser, params = {}, headers = null) => {
    if (!currentUser) return [];
    try {
      const accessLevels = [];
      if (currentUser.public) {
        accessLevels.push('public');
      } else {
        if (params.public) accessLevels.push('public');
        if (params.idp) accessLevels.push('idp');
        if (params.team) accessLevels.push('team');
      }

      const forms = await authService.getUserForms(
        currentUser,
        {
          ...params,
          active: true,
        },
        headers
      );
      const filteredForms = authService.filterForms(currentUser, forms, accessLevels);
      return await service._markMigratedForms(filteredForms);
    } catch (err) {
      log.error('Failed to get current user forms', err);
      return [];
    }
  },

  getCurrentUserSubmissions: async (currentUser, params) => {
    params = queryUtils.defaultActiveOnly(params);
    return UserSubmissions.query()
      .withGraphFetched('submissionStatus(orderDescending)')
      .withGraphFetched('submission')
      .modify('filterFormId', params.formId)
      .modify('filterFormSubmissionId', params.formSubmissionId)
      .modify('filterUserId', currentUser.id)
      .modify('filterActive', params.active)
      .modify('orderDefault');
  },

  getFormUsers: async (params) => {
    return _formUsersQuery(params);
  },

  /**
   * Lists the users with a role on a form, limited to those with any of the
   * given roles or permissions. The idps filter is ignored.
   */
  getFormTeam: async (params) => {
    return _formUsersQuery({ ...params, idps: undefined }).modify('filterHasRole');
  },

  /**
   * Checks whether the user with the given id or email has a role on a form.
   */
  isFormTeamMember: async (formId, { id, email }) => {
    if (!formId || !(id || email)) return false;

    const member = await UserFormAccess.query()
      .modify('filterFormId', formId)
      .modify('filterActive', true)
      .modify('filterUserId', id)
      .modify('filterEmailExact', email)
      .modify('filterByAccess', undefined, '*', undefined)
      .first();

    return !!member;
  },

  /**
   * Checks the groups of a tenanted form, or the team of any other form.
   */
  isFormMember: async (req, formId, target) => {
    return (await tenantService.isUserInFormGroups(req, formId, target)) ?? service.isFormTeamMember(formId, target);
  },

  getSubmissionUsers: async (params) => {
    params = queryUtils.defaultActiveOnly(params);
    const items = await UserSubmissions.query()
      .withGraphFetched('user(selectProfile)')
      .modify('filterFormSubmissionId', params.formSubmissionId)
      .modify('filterUserId', params.userId)
      .modify('filterActive', params.active)
      .modify('orderDefault');
    return items;
  },

  getUserForms: async (params) => {
    return _formUsersQuery(params);
  },

  setFormUsers: async (formId, userId, data, currentUser) => {
    // check this in middleware? 422 in valid params
    if (!formId || 0 === formId.length) {
      throw new Error();
    }

    let trx;
    try {
      trx = await FormRoleUser.startTransaction();
      // remove existing mappings...
      await FormRoleUser.query(trx).delete().where('formId', formId).where('userId', userId);

      // create the batch and insert...
      if (!Array.isArray(data)) {
        data = [data];
      }
      // remove any data that isn't for this form...
      data = data.filter((d) => d.formId === formId);
      if (userId && userId.length) {
        data = data.filter((d) => d.userId === userId);
      }
      // add an id and save them
      const items = data.map((d) => {
        return { id: uuid.v4(), createdBy: currentUser.usernameIdp, ...d };
      });
      if (items && items.length) await FormRoleUser.query(trx).insert(items);
      await trx.commit();
      return service.getFormUsers({ userId: userId, formId: formId });
    } catch (err) {
      if (trx) await trx.rollback();
      throw err;
    }
  },

  /**
   * @function modifySubmissionUser
   * Replaces the permissions a user holds on a draft. An empty list removes the user.
   * @param {string} formSubmissionId The submission id
   * @param {string} userId The id of the user to add, change or remove
   * @param {string[]} permissions Any of submission_read and submission_update
   * @param {object} currentUser The currently logged in user metadata
   * @returns {Promise<object[]>} The users on the submission
   */
  modifySubmissionUser: async (formSubmissionId, userId, permissions, currentUser) => {
    if (!uuid.validate(userId)) {
      throw new Problem(422, { detail: 'A valid userId is required.' });
    }
    if (!Array.isArray(permissions) || !permissions.every((p) => SHARED_PERMISSIONS.includes(p))) {
      throw new Problem(422, { detail: `permissions must be a list of ${SHARED_PERMISSIONS.join(', ')}.` });
    }
    if (permissions.length && userId.toLowerCase() === currentUser.id) {
      throw new Problem(422, { detail: 'You cannot share a draft with yourself.' });
    }

    let trx;
    try {
      trx = await FormSubmissionUser.startTransaction();

      // Holds off a submit until this commits
      const draft = await FormSubmission.query(trx).select('id').findOne({ id: formSubmissionId, draft: true, deleted: false }).forUpdate();
      if (!draft) {
        throw new Problem(422, { detail: 'Sharing can only be changed on a draft.' });
      }

      const submitter = await FormSubmissionUser.query(trx).findOne({ formSubmissionId, userId, permission: Permissions.SUBMISSION_CREATE });
      if (submitter) {
        throw new Problem(422, { detail: "The submitter's permissions cannot be changed." });
      }

      await FormSubmissionUser.query(trx).delete().where({ formSubmissionId, userId });
      if (permissions.length) {
        const items = [...new Set(permissions)].map((permission) => ({
          id: uuid.v4(),
          formSubmissionId,
          userId,
          createdBy: currentUser.usernameIdp,
          permission,
        }));
        await FormSubmissionUser.query(trx).insert(items);
      }
      await trx.commit();
    } catch (err) {
      if (trx) await trx.rollback();
      throw err;
    }
    return service.getSubmissionUsers({ formSubmissionId });
  },
  removeMultiUsers: async (formId, data) => {
    // create the batch and insert...
    if (Array.isArray(data) && data.length !== 0 && formId) {
      // check if they're deleting the only owner
      const userRoles = await FormRoleUser.query().where('formId', formId).where('role', Roles.OWNER);
      if (userRoles.every((ur) => data.includes(ur.userId))) {
        throw new Problem(400, { detail: "Can't remove all the owners." });
      }
      let trx;
      try {
        trx = await FormRoleUser.startTransaction();
        // remove existing mappings...
        await FormRoleUser.query(trx).delete().where('formId', formId).whereIn('userId', data);

        await trx.commit();
        return;
      } catch (err) {
        if (trx) await trx.rollback();
        throw err;
      }
    }
  },
  /*
   *
   * @param data An array of roles being applied to a user id for a form id
   * @param currentUser A user that contains an array of form objects and the roles
   *                     that user has for that form.
   */
  setUserForms: async (userId, formId, data, currentUser) => {
    // check this in middleware? 422 in valid params
    if (!userId || 0 === userId.length) {
      throw new Error();
    }

    // check if they're deleting the only owner
    const userRoles = await FormRoleUser.query().where('formId', formId).where('role', Roles.OWNER);

    // create the batch...
    if (!Array.isArray(data)) {
      data = [data];
    }
    // remove any data that isn't for this userId...
    data = data.filter((d) => d.userId === userId);
    if (formId && formId.length) {
      data = data.filter((d) => d.formId === formId);
    }

    // If trying to remove the only owner
    if (
      userRoles.length === 1 &&
      userRoles.some((ur) => ur.role === Roles.OWNER) &&
      userRoles.some((ur) => ur.userId === userId.toLowerCase()) &&
      !data.some((d) => d.role === Roles.OWNER)
    ) {
      throw new Problem(400, { detail: "Can't remove the only owner." });
    }

    let trx;
    try {
      trx = await FormRoleUser.startTransaction();
      // remove existing mappings...
      await FormRoleUser.query(trx).delete().where('userId', userId).where('formId', formId);

      // add an id and save them
      const items = data.map((d) => {
        return { id: uuid.v4(), createdBy: currentUser.usernameIdp, ...d };
      });
      if (items && items.length) await FormRoleUser.query(trx).insert(items);
      await trx.commit();
      // return the new mappings
      const result = await service.getUserForms({
        userId: userId,
        formId: formId,
      });
      return result;
    } catch (err) {
      if (trx) await trx.rollback();
      throw err;
    }
  },

  getIdentityProviders: (params) => {
    return idpService.getIdentityProviders(params.active);
  },
};

module.exports = service;
