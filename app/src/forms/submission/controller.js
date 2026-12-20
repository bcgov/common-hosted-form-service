const Problem = require('api-problem');

const docGenService = require('../../components/docGenService');

const { Regex, Statuses } = require('../common/constants');
const emailService = require('../email/emailService');
const documentTemplateService = require('../form/documentTemplate/service');
const log = require('../../components/log')(module.filename);
const rbacService = require('../rbac/service');
const userService = require('../user/service');

const service = require('./service');

const EMAIL = new RegExp(Regex.EMAIL);

const chefsTemplate = (submission) => {
  /*
    A helper method to build the data object for CDOGS export
   */
  return {
    ...submission.submission.submission.data,
    chefs: {
      formVersion: submission.version.version,
      submissionId: submission.submission.id,
      confirmationId: submission.submission.confirmationId,
      createdBy: submission.submission.createdBy,
      createdAt: submission.submission.createdAt,
      updatedBy: submission.submission.updatedBy,
      updatedAt: submission.submission.updatedAt,
      isDraft: submission.submission.draft,
      isDeleted: submission.submission.deleted,
    },
  };
};

module.exports = {
  read: async (req, res, next) => {
    try {
      const response = await service.read(req.params.formSubmissionId);
      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  },
  update: async (req, res, next) => {
    try {
      const response = await service.update(req.params.formSubmissionId, req.body, req.currentUser, req.headers.referer, undefined, req.headers.cookie);
      if (!response) {
        // Return Bad request if we're trying to save draft on already submitted record
        res.status(400).json({ detail: 'Incorrect Submission status.' });
      } else {
        res.status(200).json(response);
      }
    } catch (error) {
      next(error);
    }
  },
  delete: async (req, res, next) => {
    try {
      const response = await service.delete(req.params.formSubmissionId, req.currentUser);
      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  },
  deleteMultipleSubmissions: async (req, res, next) => {
    try {
      let submissionIds = req.body && req.body.submissionIds ? req.body.submissionIds : [];
      const response = await service.deleteMultipleSubmissions(submissionIds, req.currentUser);
      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  },
  restoreMultipleSubmissions: async (req, res, next) => {
    try {
      let submissionIds = req.body && req.body.submissionIds ? req.body.submissionIds : [];
      const response = await service.restoreMultipleSubmissions(submissionIds, req.currentUser);
      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  },
  restore: async (req, res, next) => {
    try {
      const response = await service.restore(req.params.formSubmissionId, req.body, req.currentUser);
      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  },
  readOptions: async (req, res, next) => {
    try {
      const response = await service.readOptions(req.params.formSubmissionId);
      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  },
  getNotes: async (req, res, next) => {
    try {
      const response = await service.getNotes(req.params.formSubmissionId);
      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  },
  addNote: async (req, res, next) => {
    try {
      const response = await service.addNote(req.params.formSubmissionId, req.body, req.currentUser);
      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  },
  getStatus: async (req, res, next) => {
    try {
      const response = await service.getStatus(req.params.formSubmissionId);
      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  },
  addStatus: async (req, res, next) => {
    try {
      // Validate assignee before writing status to avoid DB FK constraint errors.
      if (req.body?.assignedToUserId) {
        const dbUser = await userService.read(req.body.assignedToUserId).catch(() => null);
        if (!dbUser?.id) {
          return res
            .status(400)
            .json({ detail: 'Assigned user must sign in to CHEFS at least once before they can be assigned a submission.', key: 'trans.statusPanel.assignedUserNotLoggedIn' });
        }
      }

      const tasks = [service.changeStatusState(req.params.formSubmissionId, req.body, req.currentUser), service.read(req.params.formSubmissionId)];
      const [response, submission] = await Promise.all(tasks);
      // send an email (async in the background)
      if (req.body.code === Statuses.ASSIGNED && req.body.assignmentNotificationEmail) {
        emailService
          .statusAssigned(submission.form.id, response[0], req.body.assignmentNotificationEmail, req.body.revisionNotificationEmailContent, req.headers.referer)
          .catch((error) => {
            log.error('Failed to send status assigned email', { error, submissionId: submission.id, userId: req.currentUser.id });
          });
      } else if (req.body.code === Statuses.COMPLETED && req.body.submissionUserEmails) {
        emailService
          .statusCompleted(submission.form.id, response[0], req.body.submissionUserEmails, req.body.revisionNotificationEmailContent, req.headers.referer)
          .catch((error) => {
            log.error('Failed to send status completed email', { error, submissionId: submission.id, userId: req.currentUser.id });
          });
      } else if (req.body.code === Statuses.REVISING && req.body.submissionUserEmails) {
        emailService
          .statusRevising(submission.form.id, response[0], req.body.submissionUserEmails, req.body.revisionNotificationEmailContent, req.headers.referer)
          .catch((error) => {
            log.error('Failed to send status revising email', { error, submissionId: submission.id, userId: req.currentUser.id });
          });
      }
      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  },
  email: async (req, res, next) => {
    try {
      const { form } = await service.read(req.params.formSubmissionId);
      if (!form.enableSubmitterEmailReceipt) {
        throw new Problem(403, { detail: 'Email receipts are turned off for this form.' });
      }

      const to = typeof req.body?.to === 'string' ? req.body.to.trim() : '';
      if (!EMAIL.test(to)) {
        throw new Problem(422, { detail: 'to must be a valid email address.' });
      }
      if (form.enableTeamMemberDraftShare && !(await rbacService.isFormMember(req, form.id, { email: to }))) {
        throw new Problem(422, { detail: 'Receipts for this form can only be sent to members of the form.' });
      }

      const response = await emailService.submissionConfirmation(form.id, req.params.formSubmissionId, { ...req.body, to }, req.headers.referer);
      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  },
  getEmailRecipients: async (req, res, next) => {
    try {
      const response = await service.getEmailRecipients(req.params.formSubmissionId);
      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  },
  addEmailRecipients: async (req, res, next) => {
    try {
      const response = await service.addEmailRecipients(req.params.formSubmissionId, req.body.emailRecipients);
      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  },

  /**
   * Takes a document template ID and a form submission ID and renders the
   * template into a document.
   *
   * @param {Object} req the Express object representing the HTTP request.
   * @param {Object} res the Express object representing the HTTP response.
   * @param {Object} next the Express chaining function.
   */
  templateRender: async (req, res, next) => {
    try {
      const submission = await service.read(req.params.formSubmissionId);
      const template = await documentTemplateService.documentTemplateRead(req.params.documentTemplateId);
      const fileName = template.filename.substring(0, template.filename.lastIndexOf('.'));
      const fileExtension = template.filename.substring(template.filename.lastIndexOf('.') + 1);
      const convertTo = req.query.convertTo || 'pdf';
      const templateBody = {
        data: chefsTemplate(submission),
        options: {
          convertTo: convertTo,
          overwrite: true,
          reportName: fileName,
        },
        template: {
          content: template.template.toString(),
          encodingType: 'base64',
          fileType: fileExtension,
        },
      };

      const { data, headers, status } = await docGenService.templateUploadAndRender({
        formId: submission.form.id,
        tenantId: req.currentUser?.tenantId,
        submissionId: req.params.formSubmissionId,
        templateBody,
        currentUser: req.currentUser,
      });
      const contentDisposition = headers['content-disposition'];

      res
        .status(status)
        .set({
          'Content-Disposition': contentDisposition ? contentDisposition : 'attachment',
          'Content-Type': headers['content-type'],
          'X-Content-Type-Options': 'nosniff',
        })
        .send(data);
    } catch (error) {
      next(error);
    }
  },

  /**
   * Takes a document template file and a form submission ID and renders the
   * template into a document.
   *
   * @param {Object} req the Express object representing the HTTP request.
   * @param {Object} res the Express object representing the HTTP response.
   * @param {Object} next the Express chaining function.
   */
  templateUploadAndRender: async (req, res, next) => {
    try {
      const submission = await service.read(req.params.formSubmissionId);

      const templateBody = {
        options: req.body?.options,
        template: req.body?.template,
        data: chefsTemplate(submission),
      };

      const { data, headers, status } = await docGenService.templateUploadAndRender({
        formId: submission.form.id,
        tenantId: req.currentUser?.tenantId,
        submissionId: req.params.formSubmissionId,
        templateBody,
        currentUser: req.currentUser,
      });
      const contentDisposition = headers['content-disposition'];
      res
        .status(status)
        .set({
          'Content-Disposition': contentDisposition || 'attachment',
          'Content-Type': headers['content-type'],
          'X-Content-Type-Options': 'nosniff',
        })
        .send(data);
    } catch (error) {
      next(error);
    }
  },

  listEdits: async (req, res, next) => {
    try {
      const response = await service.listEdits(req.params.formSubmissionId);
      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  },
  checkSubmitterRevision: async (req, res, next) => {
    try {
      const response = await service.checkSubmitterRevision(req.params.formSubmissionId, req.currentUser);
      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  },
  performSubmitterRevision: async (req, res, next) => {
    try {
      const response = await service.performSubmitterRevision(req.params.formSubmissionId, req.currentUser);
      if (!response) {
        res.status(400).json({ detail: 'Incorrect Submission status.' });
      } else {
        res.status(200).json(response);
      }
    } catch (error) {
      next(error);
    }
  },
};
