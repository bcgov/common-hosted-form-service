const uuid = require('uuid');

const { Statuses } = require('../common/constants');
const { findFileIds } = require('../common/utils');
const {
  Form,
  FormGroup,
  FormVersion,
  FormSubmission,
  FormSubmissionStatus,
  FormSubmissionUser,
  FileStorage,
  Note,
  SubmissionAudit,
  SubmissionMetadata,
} = require('../common/models');
const formService = require('../form/service');
const permissionService = require('../permission/service');
const { eventStreamService, SUBMISSION_EVENT_TYPES } = require('../../components/eventStreamService');
const fileService = require('../file/service');
const { checkIsFormExpired } = require('../common/scheduleService');

const updateService = require('./updateService');

const service = {
  // -------------------------------------------------------------------------------------------------------
  // Submissions
  // -------------------------------------------------------------------------------------------------------
  _fetchSubmissionData: async (formSubmissionId) => {
    const meta = await SubmissionMetadata.query().where('submissionId', formSubmissionId).first().throwIfNotFound();

    return await Promise.all([
      FormSubmission.query().findById(meta.submissionId).throwIfNotFound(),
      FormVersion.query().findById(meta.formVersionId).throwIfNotFound(),
      Form.query()
        .findById(meta.formId)
        .allowGraph('[formMetadata,identityProviders]')
        .withGraphFetched('formMetadata')
        .withGraphFetched('identityProviders(orderDefault)')
        .throwIfNotFound(),
      FormGroup.query().where('formId', meta.formId).select('groupId'),
    ]).then(async (data) => {
      const form = data[2];
      // Process schedule status same way readPublishedForm does
      if (form.schedule) {
        form.schedule = checkIsFormExpired(form.schedule);
      }
      // Expose whether this form uses CSTAR group-based access control so the
      // submit view can drive appropriate UI without a separate API call.
      form.hasGroups = data[3].length > 0;
      return {
        submission: data[0],
        version: data[1],
        form: form,
        unpublishedDraft: await service._isUnpublishedDraft(data[0], meta.formId),
      };
    });
  },

  /**
   * Whether the submission is a never-submitted draft on a form that has no
   * published version, and so can no longer be opened or submitted. A submission
   * being revised is also stored as a draft, but it has a status history and
   * stays editable.
   *
   * @param {object} submission the submission record.
   * @param {string} formId the form the submission is for.
   * @returns {Promise<boolean>} true if the draft is closed.
   */
  _isUnpublishedDraft: async (submission, formId) => {
    if (!submission.draft || (await formService.isPublished(formId))) return false;
    const status = await FormSubmissionStatus.query().modify('filterSubmissionId', submission.id).first();
    return !status;
  },

  // -------------------------------------------------------------------------------------------------------
  // Submissions
  // -------------------------------------------------------------------------------------------------------
  _fetchSpecificSubmissionData: async (formSubmissionIds) => {
    const meta = await SubmissionMetadata.query().whereIn('submissionId', formSubmissionIds);

    if (meta.length > 0) {
      let submissionIds = meta.map((SubmissionMetadata) => SubmissionMetadata.submissionId);
      let formVersionId = [...new Set(meta.map((SubmissionMetadata) => SubmissionMetadata.formVersionId))].at(0);
      let formId = [...new Set(meta.map((SubmissionMetadata) => SubmissionMetadata.formId))].at(0);
      return await Promise.all([
        FormSubmission.query().findByIds(submissionIds).throwIfNotFound(),
        FormVersion.query().findByIds(formVersionId).throwIfNotFound(),
        Form.query()
          .findByIds(formId)
          .allowGraph('[formMetadata,identityProviders]')
          .withGraphFetched('formMetadata')
          .withGraphFetched('identityProviders(orderDefault)')
          .throwIfNotFound(),
      ]).then((data) => {
        return {
          submission: data[0],
          version: data[1],
          form: data[2],
        };
      });
    }
    return [];
  },

  /**
   * Given the data for a submission, find the file uploads.
   *
   * @param {object} data the data for a submission.
   * @returns an array of file UUIDs.
   */
  _findFileIds: (data) => findFileIds(data?.submission?.data),

  read: (formSubmissionId) => service._fetchSubmissionData(formSubmissionId),

  readSubmissionData: (formSubmissionIds) => service._fetchSpecificSubmissionData(formSubmissionIds),

  update: async (formSubmissionId, data, currentUser, referrer, etrx = undefined, cookie = undefined) => {
    return updateService.update(service, formSubmissionId, data, currentUser, referrer, etrx, cookie);
  },

  /**
   * @function setDraftState
   * Changes the draft state of this submission
   * @param {string} submissionId The submission id
   * @param {boolean} draft Mark submission id as a draft or not
   * @param {object} currentUser The currently logged in user metadata
   * @param {object} [etrx=undefined] An optional Objection Transaction object
   * @returns The new form submission object
   * @throws The error encountered upon db transaction failure
   */
  setDraftState: async (submissionId, draft, currentUser, etrx = undefined) => {
    let trx;
    try {
      trx = etrx || (await FormSubmissionStatus.startTransaction());

      const result = await FormSubmission.query(trx).patchAndFetchById(submissionId, {
        draft: draft,
        updatedBy: currentUser.usernameIdp,
      });

      if (!etrx) await trx.commit();
      return result;
    } catch (err) {
      if (!etrx && trx) await trx.rollback();
      throw err;
    }
  },

  delete: async (formSubmissionId, currentUser) => {
    let trx;
    let result;
    try {
      trx = await FormSubmission.startTransaction();
      const now = new Date().toISOString();
      await FormSubmission.query(trx).patchAndFetchById(formSubmissionId, {
        deleted: true,
        updatedBy: currentUser.usernameIdp,
        updatedAt: now,
      });
      await trx.commit();
      result = await service.read(formSubmissionId);
    } catch (err) {
      if (trx) await trx.rollback();
      throw err;
    }
    if (result) {
      await eventStreamService.onSubmit(SUBMISSION_EVENT_TYPES.DELETED, result.submission, false);
      return result;
    }
  },

  /**
   * Hard delete a submission and all its related data
   *
   * @param {string} submissionId - The ID of the submission to delete
   * @returns {Object} Result indicating success or failure
   */
  deleteSubmissionAndRelatedData: async (submissionId) => {
    let trx;
    let fileRecords = [];
    try {
      trx = await FileStorage.startTransaction();

      // Capture the file rows up front so we can remove the stored objects once
      // everything has been deleted from the database and committed.
      fileRecords = await FileStorage.query(trx).where('formSubmissionId', submissionId);

      // Delete in the correct order based on foreign key dependencies

      // 1. Delete notes
      await Note.query(trx).where('submissionId', submissionId).delete();

      // 2. Delete status records
      await FormSubmissionStatus.query(trx).where('submissionId', submissionId).delete();

      // 3. Delete user associations
      await FormSubmissionUser.query(trx).where('formSubmissionId', submissionId).delete();

      // 4. Delete file records
      await FileStorage.query(trx).where('formSubmissionId', submissionId).delete();

      // 5. Delete the submission record
      const result = await FormSubmission.query(trx).where('id', submissionId).delete();

      await trx.commit();

      // Now that the DB rows are committed, purge the stored objects. This is
      // best-effort and runs outside the transaction: a storage failure just
      // leaves an orphan to be cleaned up later rather than failing the delete.
      for (const file of fileRecords) {
        await fileService.deleteStorageObject(file);
      }

      return { success: result > 0 };
    } catch (error) {
      if (trx) await trx.rollback();
      throw error;
    }
  },

  deleteMultipleSubmissions: async (submissionIds, currentUser) => {
    let trx;
    try {
      trx = await FormSubmission.startTransaction();
      const now = new Date().toISOString();
      await FormSubmission.query(trx).patch({ deleted: true, updatedBy: currentUser.usernameIdp, updatedAt: now }).whereIn('id', submissionIds);
      await trx.commit();
      return await service.readSubmissionData(submissionIds);
    } catch (err) {
      if (trx) await trx.rollback();
      throw err;
    }
  },

  restoreMultipleSubmissions: async (submissionIds, currentUser) => {
    let trx;
    try {
      trx = await FormSubmission.startTransaction();
      await FormSubmission.query(trx)
        .patch({
          deleted: false,
          updatedBy: currentUser.usernameIdp,
        })
        .whereIn('id', submissionIds);
      await trx.commit();
      return await service.readSubmissionData(submissionIds);
    } catch (err) {
      if (trx) await trx.rollback();
      throw err;
    }
  },

  restore: async (formSubmissionId, data, currentUser) => {
    let trx;
    try {
      trx = await FormSubmission.startTransaction();
      await FormSubmission.query(trx).patchAndFetchById(formSubmissionId, {
        deleted: data.deleted,
        updatedBy: currentUser.usernameIdp,
      });
      await trx.commit();
      return await service.read(formSubmissionId);
    } catch (err) {
      if (trx) await trx.rollback();
      throw err;
    }
  },

  readOptions: async (formSubmissionId) => {
    const meta = await SubmissionMetadata.query().where('submissionId', formSubmissionId).first().throwIfNotFound();

    const form = await formService.readFormOptions(meta.formId);

    return {
      submission: {
        id: meta.submissionId,
        formVersionId: meta.formId,
      },
      version: {
        id: meta.formVersionId,
        formId: meta.formId,
      },
      form: form,
    };
  },

  /** get the audit history metadata (nothing that edited a draft for now) */
  listEdits: (submissionId) => {
    return SubmissionAudit.query()
      .select('id', 'updatedByUsername', 'actionTimestamp', 'action')
      .modify('filterSubmissionId', submissionId)
      .modify('filterDraft', false)
      .modify('orderDefault');
  },
  // --------------------------------------------------------------------------------------------/Submissions

  // -------------------------------------------------------------------------------------------------------
  // Notes
  // -------------------------------------------------------------------------------------------------------
  _createNote: async (submissionId, data, currentUser) => {
    let trx;
    try {
      trx = await Note.startTransaction();
      const result = await Note.query(trx).insertAndFetch({
        id: uuid.v4(),
        submissionId: submissionId,
        submissionStatusId: data.submissionStatusId,
        note: data.note,
        userId: data.userId,
        createdBy: currentUser.usernameIdp,
      });
      await trx.commit();

      return result;
    } catch (err) {
      if (trx) await trx.rollback();
      throw err;
    }
  },

  /** Add a note for a specific submission */
  addNote: (formSubmissionId, data, currentUser) => {
    return service._createNote(formSubmissionId, data, currentUser);
  },

  /** Get notes for a specific submission */
  getNotes: (formSubmissionId) => {
    return Note.query().modify('filterSubmissionId', formSubmissionId).modify('orderDefault');
  },

  /** Get a specific note */
  getNote: (noteId) => {
    return Note.query().modify('filterId', noteId);
  },
  // -------------------------------------------------------------------------------------------------/Notes

  // -------------------------------------------------------------------------------------------------------
  // Status
  // -------------------------------------------------------------------------------------------------------
  /**
   * @function getStatus
   * Get status history for a specific submission
   * @param {string} The submission id
   * @returns The current status object
   */
  getStatus: (formSubmissionId) => {
    return FormSubmissionStatus.query().modify('filterSubmissionId', formSubmissionId).withGraphFetched('user').modify('orderDescending');
  },

  /**
   * @function changeStatusState
   * Changes the status state of this submission. This method serves as the 'state machine' for submission permissions.
   * @param {string} submissionId The submission id
   * @param {object} data The data to persist
   * @param {object} currentUser The currently logged in user metadata
   * @param {object} [etrx=undefined] An optional Objection Transaction object
   * @returns The new current status object
   * @throws The error encountered upon db transaction failure
   */
  changeStatusState: async (submissionId, data, currentUser, etrx = undefined) => {
    let trx;
    try {
      trx = etrx || (await FormSubmissionStatus.startTransaction());

      // Create a new status entry
      await service.createStatus(submissionId, data, currentUser, trx);

      // Determine draft flag state on submission - true if revising, false otherwise
      const draft = data.code === Statuses.REVISING;
      const formSubmission = await FormSubmission.query(trx).findById(submissionId);

      // Only change draft state and permissions if draft state is getting toggled
      if (formSubmission.draft !== draft) {
        await service.setDraftState(submissionId, draft, currentUser, trx);

        if (draft) {
          // Allow submitter users to edit the draft again if Revising status
          await permissionService.setUserEditable(submissionId, currentUser, trx);
        } else {
          // Prevent submitter users from editing the submission
          await permissionService.setUserReadOnly(submissionId, trx);
        }
      }

      if (!etrx) await trx.commit();
      return service.getStatus(submissionId);
    } catch (err) {
      if (!etrx && trx) await trx.rollback();
      throw err;
    }
  },

  /**
   * @function createStatus
   * Adds a status history for a specific submission
   * @param {string} submissionId The submission id
   * @param {object} data The data to persist
   * @param {object} currentUser The currently logged in user metadata
   * @param {object} [etrx=undefined] An optional Objection Transaction object
   * @returns The current status object
   * @throws The error encountered upon db transaction failure
   */
  createStatus: async (submissionId, data, currentUser, etrx = undefined) => {
    let trx;
    try {
      trx = etrx || (await FormSubmissionStatus.startTransaction());

      await FormSubmissionStatus.query(trx).insert({
        id: uuid.v4(),
        submissionId: submissionId,
        code: data.code,
        assignedToUserId: data.assignedToUserId,
        actionDate: data.actionDate,
        createdBy: currentUser.usernameIdp,
      });

      if (!etrx) await trx.commit();
      return service.getStatus(submissionId);
    } catch (err) {
      if (!etrx && trx) await trx.rollback();
      throw err;
    }
  },

  /**
   * @function getEmailRecipients
   * Get email recipients that were selected when the status was set to REVISING
   * @param {string} submissionId The submission id
   * @returns The email recipients
   */
  getEmailRecipients: (submissionId) => {
    return FormSubmissionStatus.query().modify('filterSubmissionId', submissionId).where('code', Statuses.REVISING).modify('orderDescending').first().select('emailRecipients');
  },

  /**
   * @function addEmailRecipients
   * Add email recipients of the REVISING status to the database
   * @param {string} submissionId The submission id
   * @param {string[]} emailRecipients The email recipients
   * @returns confirmation of the email recipients being added
   */
  addEmailRecipients: async (submissionId, emailRecipients) => {
    // Convert the JavaScript array to a PostgreSQL array literal
    // Convert the JavaScript array to a PostgreSQL array literal without nested template literals
    const quotedEmails = emailRecipients.map((email) => '"' + email + '"');
    const pgArray = '{' + quotedEmails.join(',') + '}';

    await FormSubmissionStatus.query()
      .modify('filterSubmissionId', submissionId)
      .where('code', Statuses.REVISING)
      .modify('orderDescending')
      .first()
      .patch({
        emailRecipients: FormSubmissionStatus.raw('?::text[]', [pgArray]),
      });
    return service.getEmailRecipients(submissionId);
  },

  // -------------------------------------------------------------------------------------------------/Notes
  checkSubmitterRevision: async (submissionId, currentUser) => {
    const meta = await SubmissionMetadata.query().where('submissionId', submissionId).first();
    if (!meta) {
      return false;
    }
    let submission;
    let form;
    let status;
    await Promise.all([
      FormSubmission.query().findById(meta.submissionId),
      FormSubmissionStatus.query().modify('filterSubmissionId', meta.submissionId).withGraphFetched('user').modify('orderDescending').first(),
      Form.query().findById(meta.formId),
    ]).then((data) => {
      submission = data[0];
      status = data[1];
      form = data[2];
    });

    const isMine = submission && submission.createdBy === currentUser.usernameIdp;
    const isSubmitted = status && status.code === Statuses.SUBMITTED;
    const submitterRevisionEnabeled = form && form.enableSubmitterRevision;
    return isMine && isSubmitted && submitterRevisionEnabeled;
  },

  performSubmitterRevision: async (submissionId, currentUser) => {
    const allowed = await service.checkSubmitterRevision(submissionId, currentUser);
    if (!allowed) {
      return false;
    }
    return await service.changeStatusState(submissionId, { code: Statuses.REVISING }, currentUser);
  },
};

module.exports = service;
