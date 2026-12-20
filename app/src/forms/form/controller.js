const config = require('config');
const { validate } = require('uuid');

const docGenService = require('../../components/docGenService');
const exportService = require('./exportService');
const service = require('./service');
const turnstileService = require('./turnstile/service');
const fileService = require('../file/service');
const log = require('../../components/log')(module.filename);
const submissionTokenService = require('../../components/submissionTokenService');
const { Permissions } = require('../common/constants');

module.exports = {
  export: async (req, res, next) => {
    try {
      const result = await exportService.export(req.params.formId, req.query, req.currentUser);
      ['Content-Disposition', 'Content-Type'].forEach((h) => {
        res.setHeader(h, result.headers[h.toLowerCase()]);
      });
      return res.send(result.data);
    } catch (error) {
      next(error);
    }
  },

  exportWithFields: async (req, res, next) => {
    try {
      const result = await exportService.export(req.params.formId, req.body, req.currentUser);
      ['Content-Disposition', 'Content-Type'].forEach((h) => {
        res.setHeader(h, result.headers[h.toLowerCase()]);
      });
      return res.send(result.data);
    } catch (error) {
      next(error);
    }
  },
  listForms: async (req, res, next) => {
    try {
      const response = await service.listForms(req.query);
      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  },
  createForm: async (req, res, next) => {
    try {
      // Extract only what the service needs - following existing pattern
      const response = await service.createForm(
        req.body,
        req.currentUser,
        req.headers // Pass headers for tenant API authentication
      );
      res.status(201).json(response);
    } catch (error) {
      next(error);
    }
  },
  readForm: async (req, res, next) => {
    try {
      // Tenancy is attached here rather than inside readForm: readForm is reused on hot
      // internal paths (listFormSubmissions) that must not pay for the extra queries. It
      // only exists with the tenant feature on; otherwise the fields are null so the
      // response shape does not change.
      const [response, tenancy] = await Promise.all([
        service.readForm(req.params.formId, req.query, req.apiUser ? null : req.currentUser, req.headers),
        config.get('cstar.tenantFeatureEnabled') ? service.readFormTenancy(req.params.formId) : { tenantId: null, migration: null },
      ]);
      const body = typeof response?.toJSON === 'function' ? response.toJSON() : response;
      res.status(200).json({ ...body, ...tenancy });
    } catch (error) {
      next(error);
    }
  },
  readFormOptions: async (req, res, next) => {
    try {
      const formId = req.params.formId;
      if (!validate(formId)) {
        res.status(400).json({ detail: `Bad formId "${formId}".` });
      } else {
        const response = await service.readFormOptions(formId, req.query);
        res.status(200).json(response);
      }
    } catch (error) {
      next(error);
    }
  },
  readPublishedForm: async (req, res, next) => {
    try {
      const response = await service.readPublishedForm(req.params.formId, req.query);
      res.set('Cache-Control', 'private, no-store');
      await turnstileService.requireProof(req, response);
      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  },
  updateForm: async (req, res, next) => {
    try {
      const response = await service.updateForm(req.params.formId, req.body, req.currentUser);
      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  },
  deleteForm: async (req, res, next) => {
    try {
      const response = await service.deleteForm(req.params.formId, req.query, req.currentUser);
      res.status(204).json(response);
    } catch (error) {
      next(error);
    }
  },
  listFormSubmissions: async (req, res, next) => {
    try {
      const formId = req.params.formId;
      if (!validate(formId)) {
        res.status(400).json({ detail: `Bad formId "${formId}".` });
      } else {
        // Extract the filterAssignedToCurrentUser parameter
        const { filterAssignedToCurrentUser, ...restQuery } = req.query;

        // Create a new params object with the filter parameter
        const params = {
          ...restQuery,
          filterAssignedToCurrentUser: filterAssignedToCurrentUser === 'true',
        };

        log.info('listFormSubmissions request', {
          formId,
          page: params.page,
          itemsPerPage: params.itemsPerPage,
          paginationEnabled: params.paginationEnabled,
          searchEnabled: params.searchEnabled,
        });

        // Pass the params and current user to the service
        const response = await service.listFormSubmissions(formId, params, req.currentUser);

        const resultCount = Array.isArray(response) ? response.length : response?.results?.length ?? 0;
        const total = Array.isArray(response) ? response.length : response?.total ?? resultCount;

        log.info('listFormSubmissions response', {
          formId,
          resultCount,
          total,
          responseType: Array.isArray(response) ? 'array' : 'object',
        });

        res.status(200).json(response);
      }
    } catch (error) {
      next(error);
    }
  },
  readVersion: async (req, res, next) => {
    try {
      res.set('Cache-Control', 'private, no-store');
      if (!req.formPermissions?.includes(Permissions.DESIGN_READ)) {
        await turnstileService.requireSubmissionProof(req);
      }
      const response = await service.readVersion(req.params.formVersionId);
      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  },
  readVersionFields: async (req, res, next) => {
    try {
      const response = await service.readVersionFields(req.params.formVersionId);
      res.status(200).json(response.filter((f) => f !== 'submit'));
    } catch (error) {
      next(error);
    }
  },
  readFormFields: async (req, res, next) => {
    try {
      const response = await service.readFormFields(req.params.formId);
      res.status(200).json({
        ...response,
        fields: response.fields.filter((f) => f !== 'submit'),
      });
    } catch (error) {
      next(error);
    }
  },
  publishVersion: async (req, res, next) => {
    try {
      const response = await service.publishVersion(req.params.formId, req.params.formVersionId, req.currentUser, req.query);
      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  },
  listSubmissions: async (req, res, next) => {
    try {
      const response = await service.listSubmissions(req.params.formVersionId, req.query);
      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  },
  createSubmission: async (req, res, next) => {
    try {
      const turnstileProof = await turnstileService.requireSubmissionProof(req);
      const response = await service.createSubmission(req.params.formVersionId, req.body, req.currentUser, { dedupKey: req.dedupKey, turnstileProof });
      // Submission-received email and submission-package job enqueue are handled
      // inside service.createSubmission (post-commit, best-effort).
      // do we want to await this? could take a while, but it could fail... maybe make an explicit api call?
      fileService.moveSubmissionFiles(response.id, req.currentUser).catch((error) => {
        log.error('Failed to move submission files', { error, submissionId: response.id, userId: req.currentUser.id });
      });

      let accessToken;
      if (req.currentUser.public && !req.body.draft) {
        const form = await service.readForm(req.params.formId);
        if (form.enableSubmissionUrlSharing === false && form.identityProviders.some((p) => p.code === 'public')) {
          accessToken = submissionTokenService.mint(response.id);
        }
      }

      res.status(201).json({ ...response, ...(accessToken && { _accessToken: accessToken }) });
    } catch (error) {
      next(error);
    }
  },
  createMultiSubmission: async (req, res, next) => {
    try {
      const turnstileProof = await turnstileService.requireSubmissionProof(req);
      const response = await service.createMultiSubmission(req.params.formVersionId, req.body, req.currentUser, turnstileProof);
      res.status(201).json(response);
    } catch (error) {
      next(error);
    }
  },
  listSubmissionFields: async (req, res, next) => {
    try {
      let fields = [];
      if (req.query.fields) {
        let splitFields = [];
        if (Array.isArray(req.query.fields)) {
          splitFields = req.query.fields.flatMap((f) => f.split(',').map((s) => s.trim()));
        } else {
          splitFields = req.query.fields.split(',').map((s) => s.trim());
        }

        // Drop invalid fields
        const validFields = await service.readVersionFields(req.params.formVersionId);
        fields = splitFields.filter((f) => validFields.includes(f));
      }

      const response = await service.listSubmissionFields(req.params.formVersionId, fields);
      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  },
  listDrafts: async (req, res, next) => {
    try {
      const response = await service.listDrafts(req.params.formId, req.query);
      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  },
  createDraft: async (req, res, next) => {
    try {
      const response = await service.createDraft(req.params.formId, req.body, req.currentUser);
      res.status(201).json(response);
    } catch (error) {
      next(error);
    }
  },
  readDraft: async (req, res, next) => {
    try {
      const response = await service.readDraft(req.params.formVersionDraftId);
      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  },
  updateDraft: async (req, res, next) => {
    try {
      const response = await service.updateDraft(req.params.formVersionDraftId, req.body, req.currentUser);
      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  },
  deleteDraft: async (req, res, next) => {
    try {
      const response = await service.deleteDraft(req.params.formVersionDraftId);
      res.status(204).json(response);
    } catch (error) {
      next(error);
    }
  },
  publishDraft: async (req, res, next) => {
    try {
      const response = await service.publishDraft(req.params.formId, req.params.formVersionDraftId, req.currentUser);
      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  },
  getStatusCodes: async (req, res, next) => {
    try {
      const response = await service.getStatusCodes(req.params.formId);
      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  },
  readApiKey: async (req, res, next) => {
    try {
      const response = await service.readApiKey(req.params.formId);
      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  },
  createOrReplaceApiKey: async (req, res, next) => {
    try {
      const response = await service.createOrReplaceApiKey(req.params.formId, req.currentUser);
      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  },
  filesApiKeyAccess: async (req, res, next) => {
    try {
      const response = await service.filesApiKeyAccess(req.params.formId, req.body.filesApiAccess);
      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  },
  deleteApiKey: async (req, res, next) => {
    try {
      const response = await service.deleteApiKey(req.params.formId);
      res.status(204).json(response);
    } catch (error) {
      next(error);
    }
  },
  getFCProactiveHelpImageUrl: async (req, res, next) => {
    try {
      const response = await service.getFCProactiveHelpImageUrl(req.params.componentId);
      res.status(200).send(response);
    } catch (error) {
      next(error);
    }
  },
  readFieldsForCSVExport: async (req, res, next) => {
    try {
      const response = await exportService.fieldsForCSVExport(req.params.formId, req.query);
      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  },
  listFormComponentsProactiveHelp: async (req, res, next) => {
    try {
      const response = await service.listFormComponentsProactiveHelp();
      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  },
  readFormSubscriptionDetails: async (req, res, next) => {
    try {
      const response = await service.readFormSubscriptionDetails(req.params.formId, req.query);
      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  },
  createOrUpdateSubscriptionDetails: async (req, res, next) => {
    try {
      const response = await service.createOrUpdateSubscriptionDetails(req.params.formId, req.body, req.currentUser);
      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  },
  readEmailTemplates: async (req, res, next) => {
    try {
      const response = await service.readEmailTemplates(req.params.formId);
      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  },
  createOrUpdateEmailTemplate: async (req, res, next) => {
    try {
      const response = await service.createOrUpdateEmailTemplate(req.params.formId, req.body, req.currentUser);
      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  },

  /**
   * Takes an uploaded document template and an ad-hoc (draft) submission object and
   * renders the template into a document. Used for previewing/printing before a
   * submission is saved, so there is no submission id — the form id comes from the
   * route. Gating and metrics are handled by docGenService.
   *
   * @param {Object} req the Express object representing the HTTP request.
   * @param {Object} res the Express object representing the HTTP response.
   * @param {Object} next the Express chaining function.
   */
  draftTemplateUploadAndRender: async (req, res, next) => {
    try {
      const { options, template } = req.body.template ?? {};
      const templateBody = { options, template, data: req.body.submission.data };
      const { data, headers, status } = await docGenService.templateUploadAndRender({
        formId: req.params.formId,
        tenantId: req.currentUser?.tenantId,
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
};
