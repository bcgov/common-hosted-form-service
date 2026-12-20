const Problem = require('api-problem');
const uuid = require('uuid');
const { Form, FormGroup, FormSubmissionUserPermissions, PublicFormAccess, Role, SubmissionMetadata, User, UserFormAccess, UserLoginHistory } = require('../common/models');
const log = require('../../components/log')(module.filename);
const { queryUtils } = require('../common/utils');

const idpService = require('../../components/idpService');
const tenantService = require('../../components/tenantService');

const { Permissions } = require('../common/constants');

const { FORM_SUBMITTER } = Permissions;

// The permissions a user can hold on a single submission.
const SUBMISSION_USER_PERMISSIONS = new Set([Permissions.SUBMISSION_CREATE, Permissions.SUBMISSION_DELETE, Permissions.SUBMISSION_READ, Permissions.SUBMISSION_UPDATE]);

const service = {
  createUser: async (data) => {
    let trx;
    try {
      trx = await User.startTransaction();

      const obj = {
        id: uuid.v4(),
        idpUserId: data.idpUserId,
        keycloakId: data.keycloakId,
        username: data.username,
        fullName: data.fullName,
        email: data.email,
        firstName: data.firstName,
        lastName: data.lastName,
        idpCode: data.idp,
      };

      await User.query(trx).insert(obj).onConflict('keycloakId').ignore();
      await trx.commit();
      const result = await service.readUser(obj.keycloakId);
      return result;
    } catch (err) {
      if (trx) await trx.rollback();
      throw err;
    }
  },

  readUser: async (keycloakId) => {
    return User.query().modify('filterKeycloakId', keycloakId).first().throwIfNotFound();
  },

  updateUser: async (id, data) => {
    let trx;
    try {
      trx = await User.startTransaction();

      const update = {
        idpUserId: data.idpUserId,
        keycloakId: data.keycloakId,
        username: data.username,
        fullName: data.fullName,
        email: data.email,
        firstName: data.firstName,
        lastName: data.lastName,
        idpCode: data.idp,
        stale: false,
      };

      await User.query(trx).patchAndFetchById(id, update);
      await trx.commit();
      const result = await service.readUser(update.keycloakId);
      return result;
    } catch (err) {
      if (trx) await trx.rollback();
      throw err;
    }
  },

  getUserId: async (userInfo) => {
    if (userInfo.public) {
      return { id: 'public', ...userInfo };
    }

    const obj = { ...userInfo };

    // if this user does not exists, add...
    let user = await User.query().first().where('idpUserId', obj.idpUserId);

    if (!user) {
      // add to the system.
      user = await service.createUser(obj);
    } else {
      // what if name or email changed?
      user = await service.updateUser(user.id, obj);
    }

    // return with the db id...
    return {
      id: user.id,
      usernameIdp: user.idpCode ? `${user.username}@${user.idpCode}` : user.username,
      ...userInfo,
    };
  },

  /**
   * Fetch the user's CSTAR group roles for a tenant.
   *
   * A failed lookup must NOT be silently treated as "the user is in no groups". For a
   * tenanted form that collapses every permission to [], which the caller then reports
   * as "you do not have access to this form" — an authorization error for what is
   * actually a service outage. Fail loudly instead.
   *
   * @param {object} userInfo the current user
   * @param {object} headers request headers, forwarded to CSTAR for auth
   * @param {string} tenantId the tenant whose groups to read
   * @param {string} context describes the caller, for the log line only
   */
  fetchTenantGroupRoles: async (userInfo, headers, tenantId, context) => {
    try {
      return await tenantService.getUserTenantGroupsAndRoles({ currentUser: userInfo, headers }, tenantId);
    } catch (err) {
      log.error(`Failed to fetch tenant groups/roles for ${context} (tenant ${tenantId})`, err);
      throw new Problem(502, {
        detail: 'Unable to verify your group membership right now. Please try again in a moment.',
      });
    }
  },

  populateItemWithTenantRoles: async (item, userGroups, allRoles) => {
    const formGroups = await FormGroup.query().modify('filterFormId', item.formId);
    const formGroupIds = formGroups.map((fg) => fg.groupId);
    const formGroupIdSet = new Set(formGroupIds);
    const matchingGroups = Array.isArray(userGroups) ? userGroups.filter((group) => formGroupIdSet.has(group.id)) : [];

    const roles = [...new Set(matchingGroups.flatMap((group) => group.roles || []))];
    const permissions = allRoles.filter((role) => roles.includes(role.code)).flatMap((role) => role.permissions.map((permission) => permission.code));

    item.roles = roles;
    item.permissions = [...new Set(permissions)];
  },

  /**
   * Replaces the roles/permissions of tenanted form-access rows with the user's group
   * roles in each form's tenant. Rows for forms with no tenant are left untouched.
   *
   * CSTAR is asked once per distinct tenant (not once per row), and the per-row group
   * lookups are independent of each other, so both steps run in parallel.
   *
   * @param {object} userInfo the current user
   * @param {object|null} headers request headers, forwarded to CSTAR for auth
   * @param {object[]} items user form access rows, updated in place
   * @param {object[]} allRoles every role with its permissions
   */
  resolveTenantRolesForItems: async (userInfo, headers, items, allRoles) => {
    const tenantItems = items.filter((item) => item?.tenantId);
    if (tenantItems.length === 0) return;

    if (!headers) {
      // Once a form belongs to a tenant, its management access comes from that
      // tenant's groups and nowhere else. With no headers we cannot ask CSTAR, so
      // fall through to no roles rather than honouring the form_role_user rows
      // migration deliberately left behind — otherwise the old team keeps the
      // access the UI told them they had lost.
      for (const item of tenantItems) {
        item.roles = [];
        item.permissions = [];
      }
      return;
    }

    // One lookup per tenant; the first row seen for a tenant names it in the log line.
    const firstItemByTenant = new Map();
    for (const item of tenantItems) {
      if (!firstItemByTenant.has(item.tenantId)) firstItemByTenant.set(item.tenantId, item);
    }
    const userGroupsByTenant = new Map(
      await Promise.all(
        [...firstItemByTenant.values()].map(async (item) => [item.tenantId, await service.fetchTenantGroupRoles(userInfo, headers, item.tenantId, `form ${item.formId}`)])
      )
    );

    await Promise.all(tenantItems.map((item) => service.populateItemWithTenantRoles(item, userGroupsByTenant.get(item.tenantId), allRoles)));
  },

  getUserForms: async (userInfo, params = {}, headers = null) => {
    params = queryUtils.defaultActiveOnly(params);
    let items = [];

    if (userInfo && userInfo.public) {
      // if the user is 'public', then we can only fetch public accessible forms...
      items = await PublicFormAccess.query().modify('filterFormId', params.formId).modify('filterActive', params.active);
      // ignore any passed in accessLevel params, only return public
      return service.filterForms(userInfo, items, ['public']);
    } else if (userInfo && userInfo.tenantId) {
      // Tenant users require headers for API authentication
      if (!headers) {
        throw new Error('Headers required for tenant user form access');
      }

      items = await UserFormAccess.query()
        .modify('filterUserId', userInfo.id)
        .modify('filterFormId', params.formId)
        .modify('filterActive', params.active)
        .modify('filterTenantId', userInfo.tenantId);

      const userGroups = await service.fetchTenantGroupRoles(userInfo, headers, userInfo.tenantId, 'selected tenant');
      const allRoles = await Role.query().withGraphFetched('permissions');

      // One CSTAR lookup above covers every row; the per-row group reads are independent.
      await Promise.all(items.map((item) => service.populateItemWithTenantRoles(item, userGroups, allRoles)));

      return service.filterForms(userInfo, items, params.accessLevels);
    } else {
      // if user has an id, then we fetch whatever forms match the query params
      const query = UserFormAccess.query().modify('filterUserId', userInfo.id).modify('filterFormId', params.formId).modify('filterActive', params.active);

      // A form associated to a tenant is governed by that tenant's groups and belongs in
      // the tenant's form list, not the personal "My Forms" list. Migration is additive —
      // it leaves form_role_user and form_identity_provider in place — so without this the
      // original owner and every matching-IDP user keep seeing a migrated form here.
      // Single-form permission checks (params.formId set) still need tenanted rows, so
      // only exclude them on list-all calls.
      if (!params.formId) {
        query.modify('filterNoTenant');
      }
      items = await query;

      // For single-form permission checks (params.formId set, e.g. hasFormPermissions
      // middleware on /form/submit, /user/draft, /user/view), resolve group-based roles
      // using the form's own tenantId from form_tenant — not from the request header,
      // since those routes never send x-tenant-id by design. This lets legitimate group
      // members access the form regardless of which tenant is currently selected in the UI.
      //
      // The trigger is the form's tenant association alone. It must NOT also require
      // `idps.length === 0`: idps govern who may submit, groups govern who may manage, and
      // a form migrated into a tenant keeps its original idps. Gating on empty idps meant
      // group roles were never resolved for migrated forms, so group members fell through
      // to the default {submission_create, form_read} row and were denied submission_read.
      if (params.formId) {
        const allRoles = await Role.query().withGraphFetched('permissions');
        await service.resolveTenantRolesForItems(userInfo, headers, items, allRoles);
      }

      // filterForms re-adds FORM_SUBMITTER (form_read, submission_create,
      // document_template_read) for anyone whose IDP matches the form's. That is kept on
      // purpose: idps govern who may SUBMIT, groups govern who may MANAGE, so a migrated
      // login-required form still accepts submissions and submitters keep their own
      // drafts — exactly what the migration screen promises. It grants no submission_read,
      // so it never exposes anyone else's submissions.
      return service.filterForms(userInfo, items, params.accessLevels);
    }
  },

  filterForms: (userInfo, items, accessLevels = []) => {
    // note that the user form access query returns submitter roles for everyone
    // we need to filter out the true access level here.
    // so we need a role, or a valid idp from login, or form needs to be public.
    let forms = [];
    let filtered = items.filter((x) => {
      // include if user has idp, or form is public, or user has an explicit role.
      if (x.idps.includes(userInfo.idpHint) || x.idps.includes('public')) {
        // always give submitter permissions to launch by idp and public
        x.permissions = Array.from(new Set([...x.permissions, ...FORM_SUBMITTER]));
        return true;
      }
      // user has permissions solely through their assigned roles...
      return x.roles.length;
    });

    if (accessLevels && accessLevels.length) {
      filtered.forEach((item) => {
        let hasPublic = false;
        let hasIdp = false;
        let hasTeam = false;
        if (accessLevels.includes('public')) {
          // must have public in form idps...
          hasPublic = item.idps.includes('public');
        } else if (accessLevels.includes('idp')) {
          // must have user's idp in idps...
          hasIdp = item.idps.includes(userInfo.idpHint);
        } else if (accessLevels.includes('team')) {
          // must have a role...
          hasTeam = item.roles.length;
        }
        if (hasPublic || hasIdp || hasTeam) {
          forms.push(service.formAccessToForm(item));
        }
      });
    } else {
      forms = filtered.map((item) => service.formAccessToForm(item));
    }
    return forms;
  },

  formAccessToForm: (item) => {
    return {
      formId: item.formId,
      formName: item.formName,
      formDescription: item.formDescription,
      labels: item.labels,
      idps: item.idps,
      active: item.active,
      formVersionId: item.formVersionId,
      version: item.version,
      published: item.published,
      versionUpdatedAt: item.versionUpdatedAt,
      roles: item.roles,
      permissions: item.permissions,
      enableOfflineSubmission: item.enableOfflineSubmission,
      tenantId: item.tenantId,
    };
  },

  recordLoginHistory: async (userId, idpCode) => {
    if (idpCode !== 'public') {
      try {
        const throttleMs = 5 * 60 * 1000;
        const threshold = new Date(Date.now() - throttleMs).toISOString();
        await UserLoginHistory.query()
          .insert({ userId, idpCode, lastLoginAt: new Date().toISOString() })
          .onConflict(['userId', 'idpCode'])
          .merge(['lastLoginAt'])
          .whereRaw('"user_login_history"."lastLoginAt" < ?', [threshold]);
      } catch (err) {
        log.error('Failed to record login history', err);
      }
    }
  },

  login: async (token) => {
    const userInfo = await idpService.parseToken(token);
    const idp = await idpService.findByIdp(userInfo.idp);
    userInfo.idp = idp.code;
    const user = await service.getUserId(userInfo);
    const canonicalCode = idp.extra?.canonicalCode || idp.code;
    // idpHint must match the idp field in form_identity_providers. For alias IDPs (e.g. azureidir),
    // resolve to the canonical parent so alias users can access forms configured for the parent IDP.
    const canonicalIdp = canonicalCode !== idp.code ? await idpService.findByCode(canonicalCode) : idp;

    await service.recordLoginHistory(user.id, idp.code);

    return {
      ...user,
      usernameIdp: idp.code === 'public' ? user.username : `${user.username}@${canonicalCode}`,
      idpHint: canonicalIdp?.idp || idp.idp,
    };
  },

  // -------------------------------------------------------------------------------------------------------------
  // Submission Data
  // -------------------------------------------------------------------------------------------------------------
  checkSubmissionPermission: async (currentUser, submissionId, permissions) => {
    if (currentUser.public) return false;
    const allowed = permissions.filter((p) => SUBMISSION_USER_PERMISSIONS.has(p));
    if (!allowed.length) return false;
    return FormSubmissionUserPermissions.query().modify('filterSubmissionId', submissionId).modify('filterUserId', currentUser.id).modify('filterByPermissions', allowed).first();
  },

  getSubmissionForm: async (submissionId) => {
    // Get this submission data for the form Id
    const meta = await SubmissionMetadata.query().where('submissionId', submissionId).first().throwIfNotFound();

    // Get the form with IDP info
    const form = await Form.query().findById(meta.formId).allowGraph('identityProviders').withGraphFetched('identityProviders(orderDefault)').throwIfNotFound();

    return {
      submission: meta,
      form: form,
    };
  },

  getMultipleSubmission: async (submissionIds) => {
    return await SubmissionMetadata.query().whereIn('submissionId', submissionIds);
  },

  // ---------------------------------------------------------------------------------------------/Submission Data
};

module.exports = service;
