const Problem = require('api-problem');
const { UniqueViolationError } = require('objection');
const uuid = require('uuid');
const { EmailTypes, FORM_NOT_PUBLISHED, ScheduleType, TenantRoles } = require('../common/constants');
const eventService = require('../event/eventService');
const authService = require('../auth/service');
const turnstileAllowance = require('./turnstile/allowanceService');
const moment = require('moment');
const {
  FileStorage,
  Form,
  FormApiKey,
  FormEmailTemplate,
  FormIdentityProvider,
  FormRoleUser,
  FormVersion,
  FormVersionDraft,
  FormStatusCode,
  FormSubmission,
  FormSubmissionStatus,
  FormSubmissionUser,
  IdentityProvider,
  SubmissionMetadata,
  FormComponentsProactiveHelp,
  FormSubscription,
  FormTenant,
  FormGroup,
  FormMigrationLog,
} = require('../common/models');
const { submissionDataField } = require('../common/models/utils');
const { falsey, findFileIds, queryUtils, typeUtils } = require('../common/utils');
const { checkIsFormExpired, isDateValid, isDateInFuture, validateSubmissionSchedule } = require('../common/scheduleService');
const { Permissions, Roles, Statuses, turnstile } = require('../common/constants');
const formMetadataService = require('./formMetadata/service');
const fileService = require('../file/service');
const formSubmissionPackageSettingsService = require('../feature/submitToEmail/settingsService');
const submitToEmailJobService = require('../feature/submitToEmail/jobService');
const { eventStreamService, SUBMISSION_EVENT_TYPES } = require('../../components/eventStreamService');
const eventStreamConfigService = require('./eventStreamConfig/service');
const tenantService = require('../../components/tenantService');
const log = require('../../components/log')(module.filename);
const { normalizeFileIds, planFileLinks } = require('../file/fileLink');
const Rolenames = [Roles.OWNER, Roles.TEAM_MANAGER, Roles.FORM_DESIGNER, Roles.SUBMISSION_REVIEWER, Roles.FORM_SUBMITTER, Roles.SUBMISSION_APPROVER];

/**
 * Validate a form schedule object
 * @param {Object} schedule The schedule object to validate
 * @returns {Object} Validation result {message, status}
 */
function validateScheduleObject(schedule = {}) {
  // If scheduling is not enabled, return success
  if (!schedule.enabled) {
    return { message: '', status: 'success' };
  }

  // Validate opening date
  if (!isDateValid(schedule.openSubmissionDateTime)) {
    return {
      message: 'Invalid open submission date.',
      status: 'error',
    };
  }

  // Validate based on schedule type
  if (schedule.scheduleType === ScheduleType.CLOSINGDATE) {
    // Validate closing date
    if (!isDateValid(schedule.closeSubmissionDateTime)) {
      return {
        message: 'Invalid closed submission date.',
        status: 'error',
      };
    }

    // Validate late submissions
    if (!isLateSubmissionConfigValid(schedule)) {
      return {
        message: 'Invalid late submission data.',
        status: 'error',
      };
    }

    // Validate closing message
    if (!isClosingMessageValid(schedule)) {
      return {
        message: 'Invalid closing message.',
        status: 'error',
      };
    }
  } else if (schedule.scheduleType !== ScheduleType.MANUAL) {
    // Invalid schedule type
    return {
      message: 'Invalid schedule type.',
      status: 'error',
    };
  }

  return { message: '', status: 'success' };
}

/**
 * Validate late submission configuration
 * @param {Object} schedule Form schedule object
 * @returns {Boolean} True if late submission config is valid
 */
function isLateSubmissionConfigValid(schedule) {
  const lateSubmissionsEnabled = schedule?.allowLateSubmissions?.enabled;

  if (lateSubmissionsEnabled) {
    const hasValidTerm = schedule?.allowLateSubmissions?.forNext?.term;

    const hasValidInterval = schedule?.allowLateSubmissions?.forNext?.intervalType;

    if (!hasValidTerm || !hasValidInterval) {
      return false;
    }
  }

  return true;
}

/**
 * Validate closing message configuration
 * @param {Object} schedule Form schedule object
 * @returns {Boolean} True if closing message is valid
 */
function isClosingMessageValid(schedule) {
  if (schedule.closingMessageEnabled) {
    return !!schedule.closingMessage;
  }
  return true;
}

async function ensureTenantFormSetup(currentUser, headers, trx, formId) {
  if (!currentUser.tenantId) {
    return;
  }

  if (!headers) {
    throw new Problem(500, 'Request headers required for tenant form creation');
  }

  const formTenant = {
    id: uuid.v4(),
    formId,
    tenantId: currentUser.tenantId,
    createdBy: currentUser.usernameIdp,
  };
  await FormTenant.query(trx).insert(formTenant);

  const reqContext = { currentUser, headers };
  const groups = await tenantService.getUserTenantGroupsAndRoles(reqContext, currentUser.tenantId);
  const adminGroups = groups.filter((group) => Array.isArray(group.roles) && group.roles.includes(TenantRoles.FORM_ADMIN));

  if (adminGroups.length === 0) {
    throw new Problem(403, 'User does not belong to any group with form_admin role');
  }

  const formGroups = adminGroups.map((group) => ({
    id: uuid.v4(),
    formId,
    groupId: group.id,
    createdBy: currentUser.usernameIdp,
  }));
  await FormGroup.query(trx).insert(formGroups);
}

const MAX_BULK_ROWS = 1000;

const service = {
  /**
   * Validates reminder settings against schedule configuration
   * Ensures reminders are only enabled when a valid schedule exists
   * Uses scheduleService for proper date validation and timezone handling
   * @param {Object} data Form data containing schedule and reminder_enabled
   * @returns {boolean} Validated reminder_enabled value
   */
  _validateReminderSettings: (data) => {
    // If reminders are not enabled, no validation needed
    if (!data.reminder_enabled) {
      return false;
    }

    // Check if schedule exists and is properly configured
    if (!data.schedule?.enabled || !data.schedule?.scheduleType || data.schedule?.scheduleType === ScheduleType.MANUAL) {
      return false;
    }

    // For CLOSINGDATE schedules, validate using scheduleService
    if (data.schedule.scheduleType === ScheduleType.CLOSINGDATE) {
      // Use checkIsFormExpired to validate the schedule
      const scheduleStatus = checkIsFormExpired(data.schedule);

      // If form is expired (not yet open or past closing), disable reminders
      if (scheduleStatus.expire && !scheduleStatus.allowLateSubmissions) {
        return false;
      }

      // Validate dates are properly set
      if (!isDateValid(data.schedule.openSubmissionDateTime)) {
        return false;
      }

      // Check if open date is in the future (reminders only make sense for future dates)
      const isOpenDateInFuture = isDateInFuture(data.schedule.openSubmissionDateTime, data.schedule.timezone || 'America/Vancouver');

      if (!isOpenDateInFuture) {
        return false;
      }
    }

    return true;
  },
  // Form schedule validation functions moved from scheduleService
  validateScheduleObject,
  isLateSubmissionConfigValid,
  isClosingMessageValid,
  _setAssigneeInSubmissionsTable: (formData) => {
    return formData.showAssigneeInSubmissionsTable === true && (formData.enableStatusUpdates || formData.enableSubmitterRevision);
  },
  _setAllowSubmitterToUploadFile: (formData) => {
    // do not allow submitter to upload files if the form is public, or if allowSubmitterToUploadFile is false.
    const isPublicForm = formData.identityProviders && Array.isArray(formData.identityProviders) && formData.identityProviders.some((idp) => idp.code === 'public');
    return !isPublicForm && !falsey(formData.allowSubmitterToUploadFile);
  },
  _setEnableOfflineSubmission: (formData) => {
    // Offline submission requires an authenticated user to sync the queue, so it
    // is never allowed on public forms. Force it off for public forms here so the
    // persisted state is consistent regardless of how the row was written (UI,
    // raw API call, hand-edited), and so a form switched to public can't retain a
    // stale true. Team forms ("Specific People") legitimately carry an empty
    // identityProviders array, so gate on the public check only — matching
    // _setAllowSubmitterToUploadFile.
    const idps = Array.isArray(formData.identityProviders) ? formData.identityProviders : [];
    const isPublicForm = idps.some((idp) => idp.code === 'public');
    return !isPublicForm && formData.enableOfflineSubmission === true;
  },
  // A body without a submission has no files; the insert's schema check then rejects it
  _findFileIds: (_schema, data) => findFileIds(data?.submission?.data),

  /**
   * Refuses, before anything is written, a new submission that names a file uploaded for
   * another form. With ownUploadsOnly, each file must also be an upload for this form that
   * no submission has yet, and _linkSubmissionFiles checks that again as it links them.
   *
   * @returns {Promise<object>} the options for _linkSubmissionFiles.
   */
  _checkFilesToLink: async (formVersion, data, ownUploadsOnly) => {
    const fileIds = service._findFileIds(formVersion.schema, data);
    const files = fileIds.length ? await fileService.findByIds(fileIds) : [];
    fileService.checkFilesForForm(files, formVersion.formId);
    if (!ownUploadsOnly) return {};

    fileService.checkUnsubmittedUploads(files, formVersion.formId);
    return { unsubmittedFor: formVersion.formId };
  },

  listForms: async (params) => {
    params = queryUtils.defaultActiveOnly(params);
    return Form.query()
      .modify('filterActive', params.active)
      .allowGraph('[identityProviders,versions]')
      .withGraphFetched('identityProviders(orderDefault)')
      .withGraphFetched('versions(selectWithoutSchema, orderVersionDescending)')
      .modify('orderNameAscending');
  },

  createForm: async (data, currentUser, headers = null) => {
    let trx;
    const scheduleData = service.validateScheduleObject(data.schedule);
    if (scheduleData.status !== 'success') {
      throw new Problem(422, `${scheduleData.message}`);
    }

    try {
      trx = await Form.startTransaction();
      const obj = {};
      obj.id = uuid.v4();
      obj.name = data.name;
      obj.description = data.description;
      obj.active = true;
      obj.labels = data.labels;
      obj.showSubmissionConfirmation = data.showSubmissionConfirmation;
      obj.sendSubmissionReceivedEmail = data.sendSubmissionReceivedEmail;
      obj.submissionReceivedEmails = data.submissionReceivedEmails;
      obj.enableStatusUpdates = data.enableStatusUpdates;
      obj.enableSubmitterRevision = data.enableSubmitterRevision;
      obj.enableSubmitterDraft = data.enableSubmitterDraft;
      obj.enableOfflineSubmission = service._setEnableOfflineSubmission(data);
      obj.enableTeamMemberDraftShare = data.enableTeamMemberDraftShare;
      obj.createdBy = currentUser?.usernameIdp || 'public';
      obj.allowSubmitterToUploadFile = service._setAllowSubmitterToUploadFile(data);
      obj.enableSubmissionUrlSharing = data.enableSubmissionUrlSharing !== false;
      // The email-receipt URL routes back to the success page, which 401s for
      // anyone but the original submitter when URL sharing is disabled, and
      // forwarding the email is exactly the leakage vector the lock closes.
      // Force-off here so the persisted state is always consistent with the
      // lock, regardless of how the row was written (UI, raw API call, hand-edited).
      obj.enableSubmitterEmailReceipt = obj.enableSubmissionUrlSharing && data.enableSubmitterEmailReceipt !== false;
      obj.hideSubmissionContentOnSuccess = data.hideSubmissionContentOnSuccess === true;
      obj.schedule = data.schedule;
      obj.subscribe = data.subscribe;
      obj.reminder_enabled = data.reminder_enabled;
      obj.enableCopyExistingSubmission = data.enableCopyExistingSubmission;
      obj.wideFormLayout = data.wideFormLayout;
      obj.deploymentLevel = data.deploymentLevel;
      obj.ministry = data.ministry;
      obj.apiIntegration = data.apiIntegration;
      obj.useCase = data.useCase;
      obj.showAssigneeInSubmissionsTable = service._setAssigneeInSubmissionsTable(data);

      await Form.query(trx).insert(obj);

      if (data.identityProviders && Array.isArray(data.identityProviders) && data.identityProviders.length) {
        const fips = [];
        for (const p of data.identityProviders) {
          const exists = await IdentityProvider.query(trx).where('code', p.code).where('active', true).first();
          if (!exists) {
            throw new Problem(422, `${p.code} is not a valid Identity Provider code`);
          }
          fips.push({ id: uuid.v4(), formId: obj.id, code: p.code, createdBy: currentUser.usernameIdp });
        }
        await FormIdentityProvider.query(trx).insert(fips);
      }

      // make this user have ALL the roles...
      if (!currentUser.tenantId) {
        const userRoles = Rolenames.map((r) => {
          return { id: uuid.v4(), createdBy: currentUser.usernameIdp, userId: currentUser.id, formId: obj.id, role: r };
        });
        await FormRoleUser.query(trx).insert(userRoles);
      }

      // create a unpublished draft
      const draft = {
        id: uuid.v4(),
        formId: obj.id,
        createdBy: currentUser.usernameIdp,
        schema: data.schema,
      };
      await FormVersionDraft.query(trx).insert(draft);

      // Map all status codes to the form - hardcoded to include all states
      const defaultStatuses = Object.values(Statuses).map((status) => ({
        id: uuid.v4(),
        formId: obj.id,
        code: status,
        createdBy: currentUser.usernameIdp,
      }));
      await FormStatusCode.query(trx).insert(defaultStatuses);

      await formMetadataService.upsert(obj.id, data.formMetadata, currentUser, trx);
      await eventStreamConfigService.upsert(obj.id, data.eventStreamConfig, currentUser, trx);
      await formSubmissionPackageSettingsService.upsert(obj.id, data.submissionPackageSettings, currentUser, trx);

      await ensureTenantFormSetup(currentUser, headers, trx, obj.id);

      await trx.commit();
      const result = await service.readForm(obj.id);
      result.draft = draft;
      return result;
    } catch (err) {
      if (trx) await trx.rollback();
      throw err;
    }
  },

  updateForm: async (formId, data, currentUser) => {
    let trx;
    try {
      const obj = await service.readForm(formId);
      trx = await Form.startTransaction();
      // do not update the active flag, that should be done via DELETE
      const scheduleData = service.validateScheduleObject(data.schedule);
      if (scheduleData.status !== 'success') {
        throw new Problem(422, `${scheduleData.message}`);
      }

      const validatedReminderEnabled = service._validateReminderSettings(data);
      // Sharing-off wins. Asymmetric with createForm: updateForm requires
      // enableSubmitterEmailReceipt === true rather than the looser !== false idiom,
      // so a partial PATCH that omits the field can't flip it on by accident.
      const sharingOn = data.enableSubmissionUrlSharing !== false;
      const upd = {
        name: data.name,
        description: data.description,
        labels: data.labels ? data.labels : [],
        enableTeamMemberDraftShare: data.enableTeamMemberDraftShare,
        showSubmissionConfirmation: data.showSubmissionConfirmation,
        enableSubmitterEmailReceipt: sharingOn && data.enableSubmitterEmailReceipt === true,
        hideSubmissionContentOnSuccess: data.hideSubmissionContentOnSuccess === true,
        sendSubmissionReceivedEmail: data.sendSubmissionReceivedEmail,
        submissionReceivedEmails: data.submissionReceivedEmails ? data.submissionReceivedEmails : [],
        enableStatusUpdates: data.enableStatusUpdates,
        enableSubmitterRevision: data.enableSubmitterRevision,
        enableSubmitterDraft: data.enableSubmitterDraft,
        enableOfflineSubmission: service._setEnableOfflineSubmission(data),
        updatedBy: currentUser.usernameIdp,
        allowSubmitterToUploadFile: service._setAllowSubmitterToUploadFile(data),
        enableSubmissionUrlSharing: sharingOn,
        schedule: data.schedule,
        subscribe: data.subscribe,
        reminder_enabled: validatedReminderEnabled,
        enableCopyExistingSubmission: data.enableCopyExistingSubmission,
        deploymentLevel: data.deploymentLevel,
        wideFormLayout: data.wideFormLayout,
        ministry: data.ministry,
        apiIntegration: data.apiIntegration,
        useCase: data.useCase,
        showAssigneeInSubmissionsTable: service._setAssigneeInSubmissionsTable({
          ...data,
          identityProviders: data.identityProviders,
        }),
      };

      await Form.query(trx).patchAndFetchById(formId, upd);

      // remove any existing links to identity providers, and the updated ones
      await FormIdentityProvider.query(trx).delete().where('formId', obj.id);

      // insert any new identity providers
      const fIdps = data.identityProviders.map((p) => ({
        id: uuid.v4(),
        formId: obj.id,
        code: p.code,
        createdBy: currentUser.usernameIdp,
      }));
      if (fIdps?.length) await FormIdentityProvider.query(trx).insert(fIdps);

      await formMetadataService.upsert(obj.id, data.formMetadata, currentUser, trx);
      await eventStreamConfigService.upsert(obj.id, data.eventStreamConfig, currentUser, trx);
      await formSubmissionPackageSettingsService.upsert(obj.id, data.submissionPackageSettings, currentUser, trx);

      await trx.commit();
      return await service.readForm(obj.id);
    } catch (err) {
      if (trx) await trx.rollback();
      throw err;
    }
  },

  deleteForm: async (formId, params, currentUser) => {
    let trx;
    try {
      const obj = await service.readForm(formId);
      trx = await Form.startTransaction();
      // for now, only handle a soft delete, we could pass in a param to do a hard delete later
      await Form.query(trx).patchAndFetchById(formId, { active: false, updatedBy: currentUser.usernameIdp });

      // If there's a current API key, hard delete that
      if (await service.readApiKey(formId)) {
        await service.deleteApiKey(formId);
      }

      await trx.commit();
      return await service.readForm(obj.id, { active: false });
    } catch (err) {
      if (trx) await trx.rollback();
      throw err;
    }
  },

  readForm: async (formId, params = {}, currentUser = null, headers = null) => {
    params = queryUtils.defaultActiveOnly(params);

    let hasPermissionsForVersions = true;
    // Making an assumption that user is turned away before this if it's protected and they're not logged in
    if (currentUser !== null && currentUser !== undefined) {
      const forms = await authService.getUserForms(
        currentUser,
        {
          ...params,
          active: true,
          formId: formId,
        },
        headers
      );
      hasPermissionsForVersions = forms.some((f) => f.permissions.includes(Permissions.DESIGN_CREATE));
    }

    const query = Form.query()
      .findById(formId)
      .modify('filterActive', params.active)
      .allowGraph('[formMetadata,submissionPackageSettings,identityProviders,versions]')
      .withGraphFetched('formMetadata')
      .withGraphFetched('submissionPackageSettings')
      .withGraphFetched('identityProviders(orderDefault)');
    if (hasPermissionsForVersions) {
      query.withGraphFetched('versions(selectWithoutSchema, orderVersionDescending)');
    }
    return query.throwIfNotFound();
  },

  /**
   * Where the form lives, and — when it got there by migration — the audit row.
   * The UI needs both: tenantId drives the "lives in a tenant" indicator, and the
   * migration record is the only trace of an action the user cannot undo.
   *
   * Kept out of readForm deliberately: readForm is called internally on hot paths
   * such as listFormSubmissions, which must not pay for two extra queries.
   *
   * @param {string} formId
   * @returns {Promise<{tenantId: string|null, migration: object|null}>}
   */
  readFormTenancy: async (formId) => {
    const [formTenant, migration] = await Promise.all([
      FormTenant.query().where({ formId }).first(),
      FormMigrationLog.query().where({ formId }).orderBy('createdAt', 'desc').first(),
    ]);
    return {
      tenantId: formTenant ? formTenant.tenantId : null,
      migration: migration ? { migratedAt: migration.createdAt, migratedBy: migration.createdBy, tenantId: migration.tenantId } : null,
    };
  },

  readFormIdentityProviders: (formId) =>
    Form.query()
      .findById(formId)
      .modify('filterActive', true)
      .select('id')
      .withGraphFetched('identityProviders')
      .modifyGraph('identityProviders', (query) => query.select('identity_provider.code'))
      .throwIfNotFound(),

  readFormOptions: (formId, params = {}) => {
    params = queryUtils.defaultActiveOnly(params);
    return Form.query()
      .findById(formId)
      .modify('filterActive', params.active)
      .select([
        'id',
        'name',
        'description',
        'enableSubmissionUrlSharing',
        'showSubmissionConfirmation',
        'enableSubmitterEmailReceipt',
        'hideSubmissionContentOnSuccess',
        'enableOfflineSubmission',
      ])
      .allowGraph('[idpHints]')
      .withGraphFetched('idpHints')
      .throwIfNotFound()
      .then(async (form) => {
        const hints = form.idpHints.map((idp) => idp.idp);
        // Include IDPs that are canonical aliases of the form's configured IDPs.
        // e.g. if a form allows 'idir', azureidir users (canonicalCode: 'idir') can also log in.
        const aliases = await IdentityProvider.query().whereRaw("extra->>'canonicalCode' = ANY(?::text[])", [hints]).where('active', true).select('idp');
        const aliasHints = aliases.map((a) => a.idp).filter((idp) => !hints.includes(idp));
        form.idpHints = [...hints, ...aliasHints];
        return form;
      });
  },

  readPublishedForm: (formId, params = {}) => {
    params = queryUtils.defaultActiveOnly(params);
    return Form.query()
      .findById(formId)
      .modify('filterActive', params.active)
      .allowGraph('[identityProviders,versions]')
      .withGraphFetched('identityProviders(orderDefault)')
      .withGraphFetched('versions(onlyPublished)')
      .throwIfNotFound()
      .then((form) => {
        // there are some configs that we don't want returned here...
        delete form.submissionReceivedEmails;
        //Lets Replace the original schedule Object as it should not expose schedule data to FE users.
        form.schedule = checkIsFormExpired(form.schedule);
        return form;
      });
  },

  _initFormSubmissionsListQuery: (formId, params, currentUser, shouldIncludeAssignee = false) => {
    const query = SubmissionMetadata.query()
      .where('formId', formId)
      .modify('filterSubmissionId', params.submissionId)
      .modify('filterConfirmationId', params.confirmationId)
      .modify('filterDraft', params.draft)
      .modify('filterDeleted', params.deleted)
      .modify('filterCreatedBy', params.createdBy)
      .modify('filterFormVersionId', params.formVersionId)
      .modify('filterVersion', params.version)
      .modify('filterformSubmissionStatusCode', params.filterformSubmissionStatusCode)
      .modify('orderDefault', !!(params.sortBy && params.page), params);

    // Only apply assigned user filter if both conditions are true
    if (shouldIncludeAssignee && params.filterAssignedToCurrentUser && currentUser?.id) {
      query.where('formSubmissionAssignedToUserId', currentUser.id);
    }

    if (params.createdAt && Array.isArray(params.createdAt) && params.createdAt.length === 2) {
      query.modify('filterCreatedAt', params.createdAt[0], params.createdAt[1]);
    }
    return query;
  },

  _shouldIncludeAssignee: (form) => {
    return form.showAssigneeInSubmissionsTable && (form.enableStatusUpdates || form.enableSubmitterRevision);
  },

  _buildSelectionAndFields: (params, shouldIncludeAssignee) => {
    const selection = ['confirmationId', 'createdAt', 'formId', 'formSubmissionStatusCode', 'submissionId', 'deleted', 'createdBy', 'formVersionId'];
    let fields = [];

    if (shouldIncludeAssignee) {
      selection.push('formSubmissionAssignedToUserId', 'formSubmissionAssignedToUsernameIdp', 'formSubmissionAssignedToEmail');
    }

    if (params.fields?.length) {
      fields = Array.isArray(params.fields) ? params.fields.flatMap((f) => f.split(',').map((s) => s.trim())) : params.fields.split(',').map((s) => s.trim());
      if (fields.includes('updatedAt')) selection.push('updatedAt');
      if (fields.includes('updatedBy')) selection.push('updatedBy');

      // Remove updatedAt and updatedBy so they won't be pulled from submission
      // columns. Also remove empty values to handle the case of trailing commas
      // and other malformed data too.
      fields = fields.filter((f) => f !== 'updatedAt' && f !== 'updatedBy' && f.trim() !== '');
      if (shouldIncludeAssignee) {
        fields = fields.filter((f) => f !== 'assignee');
      }
    }

    fields.push('lateEntry');
    return { selection, fields };
  },

  _validateSortBy: (params, selection, fields) => {
    if (params.sortBy?.column && !selection.includes(params.sortBy.column) && !fields.includes(params.sortBy.column)) {
      // don't throw an error, just remove the sortBy column, user can choose a different column
      delete params.sortBy;
    }
  },

  listFormSubmissions: async (formId, params, currentUser) => {
    log.info('listFormSubmissions service start', { formId, paginationEnabled: params.paginationEnabled });

    // First, get form settings to check if assignee data should be included
    const form = await service.readForm(formId);

    // Determine if assignee data should be included in response
    const shouldIncludeAssignee = service._shouldIncludeAssignee(form);
    const { selection, fields } = service._buildSelectionAndFields(params, shouldIncludeAssignee);
    service._validateSortBy(params, selection, fields);
    const query = service._initFormSubmissionsListQuery(formId, params, currentUser, shouldIncludeAssignee);

    query.select(
      selection,
      fields.map((f) => submissionDataField(f))
    );

    if (params.paginationEnabled) {
      const result = await service.processPaginationData(query, Number.parseInt(params.page), Number.parseInt(params.itemsPerPage), params.search, params.searchEnabled);
      log.info('listFormSubmissions service complete (pagination path)', {
        formId,
        resultCount: Array.isArray(result) ? result.length : result?.results?.length ?? 0,
      });
      return result;
    }

    log.info('listFormSubmissions service complete (non-pagination path)', { formId });
    return query;
  },

  async processPaginationData(query, page, itemsPerPage, search, searchEnabled) {
    const isSearchEnabled = (x) => (x === undefined ? false : JSON.parse(x));
    let isSearchAble = typeUtils.isBoolean(searchEnabled) ? searchEnabled : isSearchEnabled(searchEnabled);

    if (isSearchAble && search) {
      log.info('processPaginationData: using search path', { page, itemsPerPage });
      const submissionsData = await query;
      const result = this.searchSubmissions(submissionsData, search, page, itemsPerPage);
      log.info('processPaginationData: search complete', {
        inputRows: submissionsData?.length ?? 0,
        resultCount: result?.results?.length ?? 0,
        total: result?.total ?? 0,
      });
      return result;
    }

    if (itemsPerPage && Number.parseInt(itemsPerPage) >= 0 && Number.parseInt(page) >= 0) {
      log.info('processPaginationData: using page path', { page, itemsPerPage });
      const result = await query.page(Number.parseInt(page), Number.parseInt(itemsPerPage));
      log.info('processPaginationData: page complete', {
        resultCount: result?.results?.length ?? 0,
        total: result?.total ?? 0,
      });
      return result;
    }

    log.info('processPaginationData: using full fetch path (itemsPerPage invalid or -1)', {
      page,
      itemsPerPage,
      itemsPerPageParsed: Number.parseInt(itemsPerPage),
    });
    const result = await query;
    log.info('processPaginationData: full fetch complete', {
      resultCount: Array.isArray(result) ? result.length : 0,
    });
    return result;
  },

  searchSubmissions(submissionsData, search, page, itemsPerPage) {
    const result = {
      results: [],
      total: 0,
    };

    const term = search.value || search;
    const searchFields = search.fields || [];

    const ignoredFields = new Set(['submissionId', 'formVersionId', 'formId']);

    const isDateLike = (x, s) =>
      !typeUtils.isBoolean(x) && !typeUtils.isNil(x) && typeUtils.isDate(x) && moment(new Date(x)).format('YYYY-MM-DD hh:mm:ss a').toString().includes(s);

    const isStringLike = (x, s) => typeUtils.isString(x) && x.toLowerCase().includes(s.toLowerCase());

    const isNumberLike = (x, s) =>
      (typeUtils.isNil(x) || typeUtils.isBoolean(x) || (typeUtils.isNumeric(x) && typeUtils.isNumeric(s))) && Number.parseFloat(x) === Number.parseFloat(s);

    const isBoolLike = (x, s) => {
      // Only bother if the data value itself is a boolean
      if (!typeUtils.isBoolean(x)) return false;

      // If the search term is already a boolean
      if (typeUtils.isBoolean(s)) {
        return x === s;
      }

      // If the search term is a string, normalize and match "true"/"false"
      if (typeUtils.isString(s)) {
        const normalized = s.trim().toLowerCase();
        if (normalized === 'true') return x === true;
        if (normalized === 'false') return x === false;
      }

      return false;
    };

    function deepSearch(data, term) {
      if (data === null || data === undefined) return false;

      const normalized = String(term).toLowerCase();

      // Primitive
      if (typeof data !== 'object') {
        const match = isDateLike(data, term) || isStringLike(data, term) || isNumberLike(data, term) || isBoolLike(data, term);
        return match;
      }

      // Array
      if (Array.isArray(data)) {
        return data.some((item) => deepSearch(item, term));
      }

      // Object
      for (const [key, value] of Object.entries(data)) {
        // Key matches AND value is truthy → true

        if (key.toLowerCase() === normalized && Boolean(value)) {
          return true;
        }

        // Primitive value check

        if (
          typeof value !== 'object' &&
          value !== null &&
          value !== undefined &&
          (isDateLike(value, term) || isStringLike(value, term) || isNumberLike(value, term) || isBoolLike(value, term))
        ) {
          return true;
        }

        // Nested object/array
        if (typeof value === 'object') {
          if (deepSearch(value, term)) return true;
        }
      }

      return false;
    }

    const searchedData = submissionsData.filter((row) => {
      const hasSelectedFields = Array.isArray(searchFields) && searchFields.length > 0;
      const fieldsToSearch = hasSelectedFields ? searchFields : Object.keys(row);

      const matched = fieldsToSearch.some((field) => {
        if (ignoredFields.has(field)) return false;

        const value = row[field];

        // If no fields are selected → simple / shallow search only on primitives
        if (!hasSelectedFields) {
          if (value === null || value === undefined) return false;
          if (typeof value === 'object') return false; // skip objects/arrays in simple mode

          const primitiveMatch = isDateLike(value, term) || isStringLike(value, term) || isNumberLike(value, term) || isBoolLike(value, term);

          return primitiveMatch;
        }

        // If fields ARE selected → deep search into that field
        return deepSearch(value, term);
      });

      if (matched) result.total += 1;
      return matched;
    });

    // ---------------------------------------------------------
    // Pagination
    // ---------------------------------------------------------
    if (itemsPerPage === -1) {
      result.results = searchedData;
    } else {
      const start = page * itemsPerPage;
      const end = start + itemsPerPage;
      result.results = searchedData.slice(start, end);
    }

    return result;
  },

  publishVersion: async (formId, formVersionId, currentUser, params = {}) => {
    let trx;
    let result;
    // allow an unpublish if they pass in unpublish parameter with an affirmative
    const publish = params.unpublish ? falsey(params.unpublish) : true;
    try {
      const form = await service.readForm(formId);
      trx = await FormVersion.startTransaction();

      await FormVersion.query(trx)
        .patch({
          published: false,
          updatedBy: currentUser.usernameIdp,
        })
        .where('formId', form.id)
        .where('published', publish);

      await FormVersion.query(trx).findById(formVersionId).patch({
        published: publish,
        updatedBy: currentUser.usernameIdp,
      });

      await trx.commit();
      eventService.publishFormEvent(formId, formVersionId, publish);

      // return the published form/version...
      result = await service.readPublishedForm(formId);
    } catch (err) {
      if (trx) await trx.rollback();
      throw err;
    }
    if (result) {
      await eventStreamService.onPublish(formId, formVersionId, publish);
      return result;
    }
  },

  /**
   * @function isPublished
   * Whether any version of the form is published.
   * @param {string} formId The form id
   * @returns {Promise<boolean>} true if the form has a published version
   */
  isPublished: async (formId) => {
    const version = await FormVersion.query().select('id').modify('filterFormId', formId).modify('onlyPublished').first();
    return !!version;
  },

  _requirePublished: async (formId) => {
    if (!(await service.isPublished(formId))) {
      throw new Problem(403, { detail: FORM_NOT_PUBLISHED });
    }
  },

  readVersion: (formVersionId) => {
    return FormVersion.query().findById(formVersionId).throwIfNotFound();
  },

  readVersionFields: async (formVersionId) => {
    // Recursively find all field key names
    const findFields = (obj) => {
      const fields = [];
      if (!obj.hidden) {
        // Only add key if it is an input and visible
        if (obj.input) {
          fields.push(obj.key);
        } else if (Array.isArray(obj) && obj.length) {
          // Handle table layouts, where it's an array without keys.
          fields.push(obj.flatMap((o) => findFields(o)));
        } else {
          // Recursively check all children attributes that are arrays
          Object.keys(obj).forEach((key) => {
            if (Array.isArray(obj[key]) && obj[key].length) {
              fields.push(obj[key].flatMap((o) => findFields(o)));
            }
          });
        }
      }
      return fields.flat();
    };

    const { schema } = await service.readVersion(formVersionId);
    return schema.components.flatMap((c) => findFields(c));
  },

  // Returns the schema-free version list for a form plus the field keys for the
  // "current" version (the published one, falling back to the latest version if
  // none are published). This lets users who can read submissions but not the
  // form design (e.g. Reviewers) populate the submissions column picker without
  // exposing version schemas through readForm.
  readFormFields: async (formId) => {
    const versions = await FormVersion.query().modify('filterFormId', formId).modify('selectWithoutSchema').modify('orderVersionDescending');

    if (!versions.length) {
      return { versionId: null, published: false, versions: [], fields: [] };
    }

    const publishedVersion = versions.find((v) => v.published);
    const targetVersion = publishedVersion ?? versions[0];
    const fields = await service.readVersionFields(targetVersion.id);

    return {
      versionId: targetVersion.id,
      published: !!publishedVersion,
      versions,
      fields,
    };
  },
  listSubmissions: async (formVersionId, params) => {
    return FormSubmission.query().where('formVersionId', formVersionId).modify('filterCreatedBy', params.createdBy).modify('orderDescending');
  },
  // queuedAt lets an offline replay keep its original submit time and skip the
  // schedule window. It is client-supplied, so only honour it on a real replay:
  // a Dedup-Key must be present and the form must have offline submission
  // enabled. Otherwise it is ignored (returns null) so a live submission cannot
  // use it to bypass the form's open/close schedule.
  //
  // NOTE: gating on the form's *current* enableOfflineSubmission means work
  // queued while the feature was on can be stranded if an admin later turns it
  // off (or makes the form public). That is an accepted trade-off: keying off
  // the client-supplied Dedup-Key alone would let any live submission forge a
  // replay and reopen the schedule bypass.
  _resolveQueuedAt: (rawQueuedAt, dedupKey, form) => {
    if (!rawQueuedAt) return null;
    if (!dedupKey || !form.enableOfflineSubmission) return null;
    const parsed = new Date(rawQueuedAt);
    if (Number.isNaN(parsed.getTime())) {
      throw new Problem(422, { detail: 'queuedAt must be a valid timestamp.' });
    }
    // Clamp a future timestamp back to now instead of rejecting it: offline-first
    // devices often have skewed clocks, and clamping only ever tightens (never
    // loosens) the schedule bypass. Normalize to an ISO string so the stored
    // value is always a valid timestamp regardless of the client's input type.
    const clampedMs = Math.min(parsed.getTime(), Date.now());
    return new Date(clampedMs).toISOString();
  },
  /**
   * Links the files a new submission names to it, inside its transaction. The
   * rules are in file/fileLink.decideFileLink: the submitter's own pending
   * uploads are linked, files on other submissions are left where they are,
   * and any other file fails the submission with a 400. Ids that are not
   * UUIDs or not files are ignored. A file another save attached first is a
   * 409 (fileService.claimSubmissionFiles).
   *
   * @param {object} schema the form version schema.
   * @param {object} data the submission request body.
   * @param {string} submissionId the new submission.
   * @param {object} currentUser the submitter.
   * @param {object} trx the submission transaction.
   * @param {object} [options]
   * @param {string} [options.unsubmittedFor] link only uploads for this form, checked as they are linked.
   */
  _linkSubmissionFiles: async (schema, data, submissionId, currentUser, trx, { unsubmittedFor } = {}) => {
    const fileIds = normalizeFileIds(service._findFileIds(schema, data));
    if (!fileIds.length) return;

    const files = await FileStorage.query(trx).whereIn('id', fileIds);
    const { link, left } = planFileLinks({ files, submissionId, user: currentUser });
    if (left) {
      log.warn('Submission names files on other submissions', { submissionId, count: left });
    }

    await fileService.claimSubmissionFiles(submissionId, link, currentUser.usernameIdp, trx, { formId: unsubmittedFor });
  },

  // On a unique(dedupKey) violation from a concurrent duplicate insert, replay
  // the winner's submission instead of surfacing a constraint-violation error.
  // Same fail-closed identity rule as checkDedupKey: the original creator gets
  // the cached result; a different or anonymous user gets 409. When the error
  // isn't a dedupKey race, the original error is rethrown.
  _replayDedupRaceOrThrow: async (err, dedupKey, createdBy) => {
    if (dedupKey && err instanceof UniqueViolationError) {
      const existing = await FormSubmission.query().findOne({ dedupKey });
      if (existing) {
        if (existing.createdBy !== 'public' && existing.createdBy === createdBy) {
          return service.readSubmission(existing.id);
        }
        throw new Problem(409, {
          detail: 'This Dedup-Key cannot be replayed: it belongs to a different user or an anonymous submission.',
        });
      }
    }
    throw err;
  },
  _checkDraftAllowed: (form, data) => {
    if (data.draft && !form.enableSubmitterDraft) {
      throw new Problem(403, { detail: 'This form does not allow saving drafts.', code: 'DRAFTS_DISABLED' });
    }
  },
  createSubmission: async (formVersionId, data, currentUser, options = {}) => {
    let trx;
    let result;
    let createdBy;
    // ownUploadsOnly: every linked file must be an upload for this form that no submission has yet
    const { dedupKey, ownUploadsOnly } = options;
    try {
      const formVersion = await service.readVersion(formVersionId);
      const form = await service.readForm(formVersion.formId);
      const { identityProviders } = form;

      service._checkDraftAllowed(form, data);

      // queuedAt is client-supplied; only trust it for a genuine offline replay
      // (Dedup-Key present on an offline-enabled form). See _resolveQueuedAt.
      const queuedAt = service._resolveQueuedAt(data.queuedAt, dedupKey, form);

      // Skip published and schedule checks on replays: the form was open at queuedAt.
      if (!queuedAt) {
        await service._requirePublished(formVersion.formId);
        validateSubmissionSchedule(form.schedule);
      }

      const linkOptions = await service._checkFilesToLink(formVersion, data, ownUploadsOnly);

      trx = await FormSubmission.startTransaction();

      // Ensure we only record the user if the form is not public facing
      const isPublicForm = identityProviders.some((idp) => idp.code === 'public');
      createdBy = isPublicForm ? 'public' : currentUser.usernameIdp;

      const submissionId = uuid.v4();
      // Body first; server-controlled fields below override so the client can't
      // set them via the submission payload (e.g. deleted:true to hide the row,
      // or a spoofed updatedBy).
      const obj = {
        ...data,
        id: submissionId,
        formVersionId: formVersion.id,
        confirmationId: submissionId.substring(0, 8).toUpperCase(),
        createdBy: createdBy,
        queuedAt: queuedAt,
        dedupKey: dedupKey || null,
        deleted: false,
        updatedBy: null,
      };

      await turnstileAllowance.consume(trx, options.turnstileProof);
      await FormSubmission.query(trx).insert(obj);

      if (!isPublicForm && !currentUser.public) {
        // Provide the submission creator appropriate CRUD permissions if this is a non-public form
        // we decided that submitter cannot delete or update their own submission unless it's a draft
        // We know this is the submission creator when we see the SUBMISSION_CREATE permission
        // These are adjusted at the update point if going from draft to submitted, or when adding
        // team submitters to a draft
        const perms = [Permissions.SUBMISSION_CREATE, Permissions.SUBMISSION_READ];
        if (data.draft) {
          perms.push(Permissions.SUBMISSION_DELETE, Permissions.SUBMISSION_UPDATE);
        }

        const itemsToInsert = perms.map((perm) => ({
          id: uuid.v4(),
          userId: currentUser.id,
          formSubmissionId: submissionId,
          permission: perm,
          createdBy: createdBy,
        }));

        await FormSubmissionUser.query(trx).insert(itemsToInsert);
      }

      if (!data.draft) {
        // Add a SUBMITTED status if it's not a draft
        const stObj = {
          id: uuid.v4(),
          submissionId: submissionId,
          code: Statuses.SUBMITTED,
          createdBy: createdBy,
        };

        await FormSubmissionStatus.query(trx).insert(stObj);
      }

      // Linked before the submission event, so a refused link sends no event
      await service._linkSubmissionFiles(formVersion.schema, data, submissionId, currentUser, trx, linkOptions);

      if (!data.draft) eventService.formSubmissionEventReceived(formVersion.formId, formVersion.id, submissionId, data);

      await trx.commit();
      result = await service.readSubmission(obj.id);

      // Best-effort post-submission side effects. The transaction is already
      // committed, so neither may fail the submission: the package enqueue is
      // awaited but its error is swallowed, and the email is fire-and-forget.
      // 1. Queue a submission package job. enqueueForSubmission no-ops for drafts
      //    and for forms not allowlisted for submitToEmail.
      try {
        await submitToEmailJobService.enqueueForSubmission({
          formId: formVersion.formId,
          submissionId: obj.id,
          draft: data.draft,
          currentUser,
        });
      } catch (e) {
        log.error('Failed to enqueue submission package job', { error: e, submissionId: obj.id });
      }

      // 2. Submission received notification email (non-draft only). Fire-and-forget
      //    so a slow/failed email never blocks the response. Lazy require avoids a
      //    circular dependency (emailService requires this form service).
      if (!data.draft) {
        const emailService = require('../email/emailService');
        emailService
          .submissionReceived(formVersion.formId, obj.id, data, null, currentUser)
          .catch((e) => log.error('Failed to send submission received email', { error: e, submissionId: obj.id }));
      }
    } catch (err) {
      if (trx) await trx.rollback();
      // Concurrent-duplicate handling lives in a helper to keep this function's
      // cognitive complexity flat; it replays the winner or rethrows.
      return service._replayDedupRaceOrThrow(err, dedupKey, createdBy);
    }
    if (result) {
      await eventStreamService.onSubmit(SUBMISSION_EVENT_TYPES.CREATED, result, data.draft);
      return result;
    }
  },
  createMultiSubmission: async (formVersionId, data, currentUser, turnstileProof) => {
    let trx;
    try {
      const formVersion = await service.readVersion(formVersionId);

      const { identityProviders, enableSubmitterDraft, allowSubmitterToUploadFile } = await service.readForm(formVersion.formId);

      if (!enableSubmitterDraft) throw new Problem(401, `This form is not allowed to save draft.`);

      if (!allowSubmitterToUploadFile) throw new Problem(401, `This form is not allowed for multi draft upload.`);

      await service._requirePublished(formVersion.formId);

      // Ensure we only record the user if the form is not public facing
      const isPublicForm = identityProviders.some((idp) => idp.code === 'public');

      if (!isPublicForm && !currentUser.public) {
        // Provide the submission creator appropriate CRUD permissions if this is a non-public form
        // we decided that subitter cannot delete or update their own submission unless it's a draft
        // We know this is the submission creator when we see the SUBMISSION_CREATE permission
        // These are adjusted at the update point if going from draft to submitted, or when adding
        // team submitters to a draft
        const submissionDataArray = data.submission?.data;
        if (!Array.isArray(submissionDataArray) || !submissionDataArray.length) {
          throw new Problem(400, { detail: 'Bulk upload must contain at least one row.' });
        }
        if (submissionDataArray.length > MAX_BULK_ROWS && identityProviders.some(({ code }) => turnstile.protectedIDPS.includes(code))) {
          throw new Problem(400, { detail: `Bulk upload is limited to ${MAX_BULK_ROWS} rows per batch.` });
        }
        const createdBy = currentUser.usernameIdp;
        const recordWithoutData = data;
        delete recordWithoutData.submission.data;
        // let's create multiple submissions with same metadata
        const recordsToInsert = service.popFormLevelInfo(submissionDataArray).map((singleData) => {
          const submissionId = uuid.v4();
          return {
            ...recordWithoutData,
            id: submissionId,
            formVersionId: formVersion.id,
            confirmationId: submissionId.substring(0, 8).toUpperCase(),
            createdBy: createdBy,
            submission: {
              ...recordWithoutData.submission,
              data: singleData,
            },
          };
        });
        trx = await FormSubmission.startTransaction();
        await turnstileAllowance.consume(trx, turnstileProof);
        const result = await FormSubmission.query(trx).insert(recordsToInsert);
        const perms = [Permissions.SUBMISSION_CREATE, Permissions.SUBMISSION_READ];
        if (data.draft) {
          perms.push(Permissions.SUBMISSION_DELETE, Permissions.SUBMISSION_UPDATE);
        }
        let itemsToInsert = [];
        result.map((singleSubmission) => {
          itemsToInsert.push(
            ...perms.map((perm) => ({
              id: uuid.v4(),
              userId: currentUser.id,
              formSubmissionId: singleSubmission.id,
              permission: perm,
              createdBy: createdBy,
            }))
          );
        });
        await FormSubmissionUser.query(trx).insert(itemsToInsert);
        await trx.commit();
        return result;
      } else {
        throw new Problem(401, `This operation is not allowed to public.`);
      }
    } catch (err) {
      if (trx) await trx.rollback();
      throw err;
    }
  },
  listSubmissionFields: (formVersionId, fields) => {
    return FormSubmission.query()
      .select(
        'id',
        fields.map((f) => submissionDataField(f))
      )
      .where('formVersionId', formVersionId)
      .modify('orderDescending');
  },

  readSubmission: (id) => {
    return FormSubmission.query().findById(id).throwIfNotFound();
  },

  listDrafts: async (formId, params) => {
    await service.readForm(formId, queryUtils.defaultActiveOnly(params));
    return FormVersionDraft.query()
      .select('id', 'formId', 'formVersionId', 'createdBy', 'createdAt', 'updatedBy', 'updatedAt')
      .where('formId', formId)
      .modify('filterFormVersionId', params.formVersionId)
      .modify('orderDescending');
  },
  createDraft: async (formId, data, currentUser) => {
    let trx;
    try {
      const form = await service.readForm(formId);
      trx = await FormVersionDraft.startTransaction();

      // data.schema, maybe data.formVersionId
      const obj = { ...data };
      obj.id = uuid.v4();
      obj.formId = form.id;
      obj.createdBy = currentUser.usernameIdp;

      await FormVersionDraft.query(trx).insert(obj);
      await trx.commit();
      const result = await service.readDraft(obj.id);
      return result;
    } catch (err) {
      if (trx) await trx.rollback();
      throw err;
    }
  },

  updateDraft: async (formVersionDraftId, data, currentUser) => {
    let trx;
    try {
      const obj = await service.readDraft(formVersionDraftId);
      trx = await FormVersionDraft.startTransaction();
      await FormVersionDraft.query(trx).patchAndFetchById(formVersionDraftId, {
        schema: data.schema,
        formVersionId: data.formVersionId,
        updatedBy: currentUser.usernameIdp,
      });
      await trx.commit();
      return await service.readDraft(obj.id);
    } catch (err) {
      if (trx) await trx.rollback();
      throw err;
    }
  },
  readDraft: async (formVersionDraftId) => {
    return FormVersionDraft.query().findById(formVersionDraftId).throwIfNotFound();
  },
  deleteDraft: async (formVersionDraftId) => {
    return FormVersionDraft.query().deleteById(formVersionDraftId).throwIfNotFound();
  },
  publishDraft: async (formId, formVersionDraftId, currentUser) => {
    let trx;
    let result;
    let version;
    try {
      const form = await service.readForm(formId);
      const draft = await service.readDraft(formVersionDraftId);
      trx = await FormVersionDraft.startTransaction();

      version = {
        id: uuid.v4(),
        formId: form.id,
        version: form.versions.length ? form.versions[0].version + 1 : 1,
        createdBy: currentUser.usernameIdp,
        schema: draft.schema,
        published: true,
      };

      // this is where we create change the version data.
      // mark all published as not published.
      await FormVersion.query(trx).patch({ published: false }).where('formId', form.id);

      // add a record using this schema, mark as published and increment the version number
      await FormVersion.query(trx).insert(version);

      // delete the draft...
      await FormVersionDraft.query().deleteById(formVersionDraftId);
      await trx.commit();

      eventService.publishFormEvent(formId, version.id, version.published);

      // return the published version...
      result = await service.readVersion(version.id);
    } catch (err) {
      if (trx) await trx.rollback();
      throw err;
    }
    if (result) {
      await eventStreamService.onPublish(formId, version.id, version.published);
      return result;
    }
  },
  getStatusCodes: async (formId) => {
    return FormStatusCode.query().withGraphFetched('statusCode').where('formId', formId);
  },

  // -----------------------------------------------------------------------------
  // API Key
  // -----------------------------------------------------------------------------
  // Modification actions are audited in form_api_key_audit via a trigger

  // Get the current key for a form
  readApiKey: (formId) => {
    return FormApiKey.query().modify('filterFormId', formId).first();
  },

  // Add an API key to the form, delete any existing key
  createOrReplaceApiKey: async (formId, currentUser) => {
    let trx;
    try {
      const currentKey = await service.readApiKey(formId);
      trx = await FormApiKey.startTransaction();

      if (currentKey) {
        // Replace API key for the form
        await FormApiKey.query(trx).modify('filterFormId', formId).update({
          formId: formId,
          secret: uuid.v4(),
          updatedBy: currentUser.usernameIdp,
          filesApiAccess: false,
        });
      } else {
        // Add new API key for the form
        await FormApiKey.query(trx).insert({
          formId: formId,
          secret: uuid.v4(),
          createdBy: currentUser.usernameIdp,
          filesApiAccess: false,
        });
      }

      await trx.commit();
      return service.readApiKey(formId);
    } catch (err) {
      if (trx) await trx.rollback();
      throw err;
    }
  },

  // Set the filesApiAccess boolean for the api key
  filesApiKeyAccess: async (formId, filesApiAccess) => {
    let trx;
    try {
      if (typeof filesApiAccess !== 'boolean') {
        throw new Problem(400, `filesApiAccess must be a boolean`);
      }
      const currentKey = await service.readApiKey(formId);
      trx = await FormApiKey.startTransaction();

      if (currentKey) {
        await FormApiKey.query(trx).modify('filterFormId', formId).update({
          formId: formId,
          filesApiAccess: filesApiAccess,
        });
      } else {
        throw new Problem(404, `No API key found for form ${formId}`);
      }

      await trx.commit();
      return service.readApiKey(formId);
    } catch (err) {
      if (trx) await trx.rollback();
      throw err;
    }
  },

  // Hard delete the current key for a form
  deleteApiKey: async (formId) => {
    const currentKey = await service.readApiKey(formId);
    return FormApiKey.query().deleteById(currentKey.id).throwIfNotFound();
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
    let imageUrl = item === null ? '' : 'data:' + item.imageType + ';' + 'base64' + ',' + item.image;
    return { url: imageUrl };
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
  // Get the current subscription settings for a form
  readFormSubscriptionDetails: (formId) => {
    return FormSubscription.query().modify('filterFormId', formId).first();
  },
  // Update subscription settings for a form
  createOrUpdateSubscriptionDetails: async (formId, subscriptionData, currentUser) => {
    let trx;
    try {
      const subscriptionDetails = await service.readFormSubscriptionDetails(formId);
      trx = await FormSubscription.startTransaction();

      if (subscriptionDetails) {
        // Update new subscription settings for a form
        // except the eventStreamNotifications - for now, no updates via API
        subscriptionData.eventStreamNotifications = subscriptionDetails.eventStreamNotifications;
        await FormSubscription.query(trx)
          .modify('filterFormId', formId)
          .update({
            ...subscriptionData,
            updatedBy: currentUser.usernameIdp,
          });
      } else {
        // Add new subscription settings for the form
        await FormSubscription.query(trx).insert({
          id: uuid.v4(),
          ...subscriptionData,
          createdBy: currentUser.usernameIdp,
        });
      }

      await trx.commit();
      return service.readFormSubscriptionDetails(formId);
    } catch (err) {
      if (trx) await trx.rollback();
      throw err;
    }
  },

  popFormLevelInfo: (jsonPayload = []) => {
    /** This function is purely made to remove un-necessery information
     * from the json payload of submissions. It will also help to remove crucial data
     * to be removed from the payload that should not be going to DB like confirmationId,
     * formName,version,createdAt,fullName,username,email,status,assignee,assigneeEmail and
     * lateEntry
     * Example: Sometime end user use the export json file as a bulk
     * upload payload that contains formId, confirmationId and User
     * details as well so we need to remove those details from the payload.
     *
     */
    if (jsonPayload.length) {
      jsonPayload.forEach(function (submission) {
        delete submission.submit;
        delete submission.lateEntry;
        if (Object.hasOwn(submission, 'form')) {
          const propsToRemove = ['confirmationId', 'formName', 'version', 'createdAt', 'fullName', 'username', 'email', 'status', 'assignee', 'assigneeEmail'];

          propsToRemove.forEach((key) => delete submission.form[key]);
        }
      });
    }
    return jsonPayload;
  },

  // -----------------------------------------------------------------------------
  // Email Templates
  // -----------------------------------------------------------------------------

  _getDefaultEmailTemplate: (formId, type) => {
    let template;
    if (EmailTypes.SUBMISSION_CONFIRMATION === type) {
      template = {
        body: 'Thank you for your {{ form.name }} submission. You can view your submission details by visiting the following links:',
        formId: formId,
        subject: '{{ form.name }} Accepted',
        title: '{{ form.name }} Accepted',
        type: type,
      };
    }
    return template;
  },

  // Get a specific email template for a form.
  readEmailTemplate: async (formId, type) => {
    let result = await FormEmailTemplate.query().modify('filterFormId', formId).modify('filterType', type).first();

    if (result === undefined) {
      result = service._getDefaultEmailTemplate(formId, type);
    }

    return result;
  },

  // Get all the email templates for a form
  readEmailTemplates: async (formId) => {
    const hasEmailTemplate = (emailTemplates, type) => {
      return emailTemplates.some((t) => t.type === type);
    };

    let result = await FormEmailTemplate.query().modify('filterFormId', formId);

    // In the case that there is no email template in the database, use the
    // default values.
    if (!hasEmailTemplate(result, EmailTypes.SUBMISSION_CONFIRMATION)) {
      result.push(service._getDefaultEmailTemplate(formId, EmailTypes.SUBMISSION_CONFIRMATION));
    }

    return result;
  },

  createOrUpdateEmailTemplate: async (formId, data, currentUser) => {
    let transaction;
    try {
      const emailTemplate = await service.readEmailTemplate(formId, data.type);
      transaction = await FormEmailTemplate.startTransaction();

      if (emailTemplate.id) {
        // Update new email template settings for a form
        await FormEmailTemplate.query(transaction)
          .modify('filterId', emailTemplate.id)
          .update({
            ...data,
            updatedBy: currentUser.usernameIdp,
          });
      } else {
        // Add new email template settings for the form
        await FormEmailTemplate.query(transaction).insert({
          id: uuid.v4(),
          ...data,
          createdBy: currentUser.usernameIdp,
        });
      }

      await transaction.commit();

      return service.readEmailTemplates(formId);
    } catch (error) {
      if (transaction) {
        await transaction.rollback();
      }

      throw error;
    }
  },
};

module.exports = service;
