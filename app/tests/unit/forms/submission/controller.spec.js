const { getMockReq, getMockRes } = require('@jest-mock/express');

const { Statuses } = require('../../../../src/forms/common/constants');
const controller = require('../../../../src/forms/submission/controller');
const documentTemplateService = require('../../../../src/forms/form/documentTemplate/service');
const emailService = require('../../../../src/forms/email/emailService');
const rbacService = require('../../../../src/forms/rbac/service');
const service = require('../../../../src/forms/submission/service');
const userService = require('../../../../src/forms/user/service');
const docGenService = require('../../../../src/components/docGenService');

const TEST_FORM_ID = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';

describe('email', () => {
  const formSubmissionId = '1';
  let form;
  let req;

  beforeEach(() => {
    form = { id: TEST_FORM_ID, enableSubmitterEmailReceipt: true, enableTeamMemberDraftShare: false };
    req = { params: { formSubmissionId }, body: { to: ' jane@example.com ', priority: 'low' }, headers: { referer: 'a' } };
    service.read = jest.fn(async () => ({ form }));
    rbacService.isFormMember = jest.fn().mockResolvedValue(false);
    emailService.submissionConfirmation = jest.fn().mockResolvedValue({ txId: '2' });
  });

  const expectRefused = async (status) => {
    const { res, next } = getMockRes();

    await controller.email(req, res, next);

    expect(next).toBeCalledTimes(1);
    expect(next).toBeCalledWith(expect.objectContaining({ status }));
    expect(emailService.submissionConfirmation).not.toBeCalled();
    expect(res.status).not.toBeCalled();
  };

  const expectSent = async () => {
    const { res, next } = getMockRes();

    await controller.email(req, res, next);

    expect(emailService.submissionConfirmation).toBeCalledTimes(1);
    expect(emailService.submissionConfirmation).toBeCalledWith(TEST_FORM_ID, formSubmissionId, { to: 'jane@example.com', priority: 'low' }, 'a');
    expect(res.status).toBeCalledWith(200);
    expect(res.json).toBeCalledWith({ txId: '2' });
    expect(next).not.toBeCalled();
  };

  it('should send the receipt to the trimmed address', async () => {
    await expectSent();

    expect(service.read).toBeCalledWith(formSubmissionId);
    expect(rbacService.isFormMember).not.toBeCalled();
  });

  it.each([false, undefined])('should refuse when the form setting is %s', async (value) => {
    form.enableSubmitterEmailReceipt = value;

    await expectRefused(403);
  });

  it.each([[undefined], [''], ['jane'], ['jane@example.com,joe@example.com'], ['Jane <jane@example.com>'], [['jane@example.com']]])('should refuse the address %j', async (to) => {
    req.body = { to };

    await expectRefused(422);
  });

  it('should refuse a request with no body', async () => {
    req.body = undefined;

    await expectRefused(422);
  });

  it('should send to a member when the form is limited to members', async () => {
    form.enableTeamMemberDraftShare = true;
    rbacService.isFormMember.mockResolvedValue(true);

    await expectSent();

    expect(rbacService.isFormMember).toBeCalledWith(req, TEST_FORM_ID, { email: 'jane@example.com' });
  });

  it('should refuse other addresses when the form is limited to members', async () => {
    form.enableTeamMemberDraftShare = true;

    await expectRefused(422);
  });
});

describe('addStatus', () => {
  const req = {
    params: { formSubmissionId: '1' },
    body: { code: Statuses.ASSIGNED },
    currentUser: {},
    headers: { referer: 'a' },
  };

  it('should not call email service if no email specified', async () => {
    service.read = jest.fn().mockReturnValue({ form: { id: '123' } });
    service.changeStatusState = jest.fn().mockReturnValue([1, 2, 3]);
    emailService.statusAssigned = jest.fn().mockReturnValue(true);
    await controller.addStatus(req, {}, jest.fn());

    expect(service.changeStatusState).toBeCalledTimes(1);
    expect(emailService.statusAssigned).toBeCalledTimes(0);
  });

  it('should call email service if an email specified', async () => {
    req.body.assignmentNotificationEmail = 'a@a.com';
    req.body.revisionNotificationEmailContent = 'Email Content';
    service.read = jest.fn().mockReturnValue({ form: { id: '123' } });
    service.changeStatusState = jest.fn().mockReturnValue([1, 2, 3]);
    emailService.statusAssigned = jest.fn().mockReturnValue(true);
    await controller.addStatus(req, {}, jest.fn());

    expect(service.changeStatusState).toBeCalledTimes(1);
    expect(emailService.statusAssigned).toBeCalledTimes(1);
    expect(emailService.statusAssigned).toBeCalledWith('123', 1, 'a@a.com', 'Email Content', 'a');
  });

  it('should call statusRevising if email specified', async () => {
    req.body.submissionUserEmails = ['a@a.com'];
    req.body.revisionNotificationEmailContent = 'Email content';
    req.body.code = Statuses.REVISING;
    service.read = jest.fn().mockReturnValue({ form: { id: '123' } });
    service.changeStatusState = jest.fn().mockReturnValue([1, 2, 3]);
    emailService.statusRevising = jest.fn().mockReturnValue(true);
    await controller.addStatus(req, {}, jest.fn());

    expect(service.changeStatusState).toBeCalledTimes(1);
    expect(emailService.statusRevising).toBeCalledTimes(1);
    expect(emailService.statusRevising).toBeCalledWith('123', 1, ['a@a.com'], 'Email content', 'a');
  });

  it('should call statusCompleted if email specified', async () => {
    req.body.submissionUserEmails = ['a@a.com'];
    req.body.revisionNotificationEmailContent = 'Email Content';
    req.body.confirmCompleted = true;
    req.body.code = Statuses.COMPLETED;
    service.read = jest.fn().mockReturnValue({ form: { id: '123' } });
    service.changeStatusState = jest.fn().mockReturnValue([1, 2, 3]);
    emailService.statusCompleted = jest.fn().mockReturnValue(true);
    await controller.addStatus(req, {}, jest.fn());

    expect(service.changeStatusState).toBeCalledTimes(1);
    expect(emailService.statusCompleted).toBeCalledTimes(1);
    expect(emailService.statusCompleted).toBeCalledWith('123', 1, ['a@a.com'], 'Email Content', 'a');
  });

  it('should validate direct assignedToUserId and proceed when user exists', async () => {
    const req = {
      params: { formSubmissionId: '1' },
      body: {
        code: Statuses.ASSIGNED,
        assignedToUserId: '6a5ec46a-c5e1-436e-9db5-a798cc96e851',
      },
      currentUser: {},
      headers: { referer: 'a' },
    };
    const { res, next } = getMockRes();

    userService.read = jest.fn().mockResolvedValue({ id: '6a5ec46a-c5e1-436e-9db5-a798cc96e851' });
    service.read = jest.fn().mockResolvedValue({ form: { id: '123' } });
    service.changeStatusState = jest.fn().mockResolvedValue([1, 2, 3]);

    await controller.addStatus(req, res, next);

    expect(userService.read).toBeCalledWith('6a5ec46a-c5e1-436e-9db5-a798cc96e851');
    expect(service.changeStatusState).toBeCalledWith('1', req.body, req.currentUser);
    expect(res.status).toBeCalledWith(200);
    expect(next).not.toBeCalled();
  });

  it('should return 400 when direct assignedToUserId does not exist', async () => {
    const req = {
      params: { formSubmissionId: '1' },
      body: {
        code: Statuses.ASSIGNED,
        assignedToUserId: '6a5ec46a-c5e1-436e-9db5-a798cc96e851',
      },
      currentUser: {},
      headers: { referer: 'a' },
    };
    const { res, next } = getMockRes();

    userService.read = jest.fn().mockRejectedValue(new Error('not found'));
    service.changeStatusState = jest.fn();

    await controller.addStatus(req, res, next);

    expect(userService.read).toBeCalledWith('6a5ec46a-c5e1-436e-9db5-a798cc96e851');
    expect(service.changeStatusState).not.toBeCalled();
    expect(res.status).toBeCalledWith(400);
    expect(res.json).toBeCalledWith({
      detail: 'Assigned user must sign in to CHEFS at least once before they can be assigned a submission.',
      key: 'trans.statusPanel.assignedUserNotLoggedIn',
    });
    expect(next).not.toBeCalled();
  });
});

describe('template rendering', () => {
  // Define some valid request and response data. The repetition here, rather
  // than pulling data from other objects, is to improve readability.

  const validCdogsTemplate = {
    options: {
      convertTo: 'pdf',
      overwrite: true,
      reportName: 'template_hello_world',
    },
    template: {
      content: btoa('Hello {d.simpletextfield}!'),
      encodingType: 'base64',
      fileType: 'txt',
    },
  };

  const validSubmission = {
    submission: {
      confirmationId: '0763A618',
      formVersion: 1,
      id: '0763a618-de57-454b-99cc-3a7c5e992b77',
      createdAt: '2025-08-12T20:02:53.467Z',
      createdBy: 'TEST@idir',
      updatedAt: '2025-10-07T21:57:01.858Z',
      updatedBy: 'TEST2@idir',
      deleted: false,
      draft: false,
      submission: {
        data: {
          simpletextfield: 'firstName lastName',
          submit: true,
        },
      },
    },
    version: {
      version: 1,
    },
    form: {
      id: TEST_FORM_ID,
    },
  };

  const validCdogsRequest = {
    data: {
      chefs: {
        confirmationId: '0763A618',
        formVersion: 1,
        submissionId: '0763a618-de57-454b-99cc-3a7c5e992b77',
        createdAt: '2025-08-12T20:02:53.467Z',
        createdBy: 'TEST@idir',
        updatedAt: '2025-10-07T21:57:01.858Z',
        updatedBy: 'TEST2@idir',
        isDeleted: false,
        isDraft: false,
      },
      simpletextfield: 'firstName lastName',
      submit: true,
    },
    options: {
      convertTo: 'pdf',
      overwrite: true,
      reportName: 'template_hello_world',
    },
    template: {
      content: btoa('Hello {d.simpletextfield}!'),
      encodingType: 'base64',
      fileType: 'txt',
    },
  };

  const validDocumentTemplate = {
    filename: 'template_hello_world.txt',
    template: btoa('Hello {d.simpletextfield}!'),
  };

  const mockCdogsResponse = {
    data: {},
    headers: {
      'content-disposition': 'attachment; filename=template_hello_world.pdf',
    },
    status: 200,
  };

  describe('templateRender', () => {
    const validRequest = {
      body: {
        ...validCdogsTemplate,
        other: 'x',
      },
      params: {
        formSubmissionId: validSubmission.submission.id,
      },
    };

    describe('error response when', () => {
      test('unsuccessful service call', async () => {
        const error = new Error();
        service.read = jest.fn().mockRejectedValue(error);
        docGenService.templateUploadAndRender = jest.fn().mockReturnValue(mockCdogsResponse);
        const req = getMockReq(validRequest);
        const { res, next } = getMockRes();

        await controller.templateRender(req, res, next);

        expect(docGenService.templateUploadAndRender).toBeCalledTimes(0);
        expect(res.send).toBeCalledTimes(0);
        expect(res.set).toBeCalledTimes(0);
        expect(res.status).toBeCalledTimes(0);
        expect(next).toBeCalledWith(error);
      });
    });

    describe('200 response when', () => {
      test('request is valid', async () => {
        service.read = jest.fn().mockReturnValue(validSubmission);
        documentTemplateService.documentTemplateRead = jest.fn().mockReturnValue(validDocumentTemplate);
        docGenService.templateUploadAndRender = jest.fn().mockReturnValue(mockCdogsResponse);
        const req = getMockReq(validRequest);
        const { res, next } = getMockRes();
        await controller.templateRender(req, res, next);

        expect(docGenService.templateUploadAndRender).toBeCalledTimes(1);
        expect(docGenService.templateUploadAndRender).toBeCalledWith(expect.objectContaining({ templateBody: validCdogsRequest, formId: TEST_FORM_ID }));
        expect(res.send).toBeCalledTimes(1);
        expect(res.set).toBeCalledWith(
          expect.objectContaining({
            'Content-Disposition': 'attachment; filename=template_hello_world.pdf',
          })
        );
        expect(res.status).toBeCalledWith(200);
      });

      test('cdogs response has no content disposition', async () => {
        service.read = jest.fn().mockReturnValue(validSubmission);
        documentTemplateService.documentTemplateRead = jest.fn().mockReturnValue(validDocumentTemplate);
        const cdogsResponse = structuredClone(mockCdogsResponse);
        delete cdogsResponse.headers['content-disposition'];
        docGenService.templateUploadAndRender = jest.fn().mockReturnValue(cdogsResponse);
        const req = getMockReq(validRequest);
        const { res, next } = getMockRes();

        await controller.templateRender(req, res, next);

        expect(docGenService.templateUploadAndRender).toBeCalledTimes(1);
        expect(docGenService.templateUploadAndRender).toBeCalledWith(expect.objectContaining({ templateBody: validCdogsRequest, formId: TEST_FORM_ID }));
        expect(res.send).toBeCalledTimes(1);
        expect(res.set).toBeCalledWith(
          expect.objectContaining({
            'Content-Disposition': 'attachment',
          })
        );
        expect(res.status).toBeCalledWith(200);
      });
    });
  });

  describe('templateUploadAndRender', () => {
    const validRequest = {
      body: {
        ...validCdogsTemplate,
        other: 'x',
      },
      params: {
        formSubmissionId: validSubmission.submission.submissionId,
      },
    };

    describe('error response when', () => {
      test('unsuccessful service call', async () => {
        const error = new Error();
        service.read = jest.fn().mockRejectedValue(error);
        docGenService.templateUploadAndRender = jest.fn().mockReturnValue(mockCdogsResponse);
        const req = getMockReq(validRequest);
        const { res, next } = getMockRes();

        await controller.templateUploadAndRender(req, res, next);

        expect(docGenService.templateUploadAndRender).toBeCalledTimes(0);
        expect(res.send).toBeCalledTimes(0);
        expect(res.set).toBeCalledTimes(0);
        expect(res.status).toBeCalledTimes(0);
        expect(next).toBeCalledWith(error);
      });
    });

    describe('200 response when', () => {
      test('request is valid', async () => {
        service.read = jest.fn().mockReturnValue(validSubmission);
        docGenService.templateUploadAndRender = jest.fn().mockReturnValue(mockCdogsResponse);
        const req = getMockReq(validRequest);
        const { res, next } = getMockRes();

        await controller.templateUploadAndRender(req, res, next);

        expect(docGenService.templateUploadAndRender).toBeCalledTimes(1);
        expect(docGenService.templateUploadAndRender).toBeCalledWith(expect.objectContaining({ templateBody: validCdogsRequest, formId: TEST_FORM_ID }));
        expect(res.send).toBeCalledTimes(1);
        expect(res.set).toBeCalledWith(
          expect.objectContaining({
            'Content-Disposition': 'attachment; filename=template_hello_world.pdf',
          })
        );
        expect(res.status).toBeCalledWith(200);
      });

      test('cdogs response has no content disposition', async () => {
        service.read = jest.fn().mockReturnValue(validSubmission);
        const cdogsResponse = structuredClone(mockCdogsResponse);
        delete cdogsResponse.headers['content-disposition'];
        docGenService.templateUploadAndRender = jest.fn().mockReturnValue(cdogsResponse);
        const req = getMockReq(validRequest);
        const { res, next } = getMockRes();

        await controller.templateUploadAndRender(req, res, next);

        expect(docGenService.templateUploadAndRender).toBeCalledTimes(1);
        expect(docGenService.templateUploadAndRender).toBeCalledWith(expect.objectContaining({ templateBody: validCdogsRequest, formId: TEST_FORM_ID }));
        expect(res.send).toBeCalledTimes(1);
        expect(res.set).toBeCalledWith(
          expect.objectContaining({
            'Content-Disposition': 'attachment',
          })
        );
        expect(res.status).toBeCalledWith(200);
      });
    });
  });
});

describe('deleteMultipleSubmissions', () => {
  const returnValue = {
    submission: [
      { id: 'ac4ef441-43b1-414a-a0d4-1e2f67c2a745', formVersionId: '8d8e24ce-326f-4536-9100-a0844c27d5a0', confirmationId: 'AC4EF441', draft: false, deleted: true },
      { id: '0715b1ac-4069-4778-a868-b4f71fdea18d', formVersionId: '8d8e24ce-326f-4536-9100-a0844c27d5a0', confirmationId: '0715B1AC', draft: false, deleted: true },
    ],
    version: [{ id: '8d8e24ce-326f-4536-9100-a0844c27d5a0', formId: 'a9ac13d3-340d-4b73-8920-8c8776b4eeca', version: 1, schema: {}, createdBy: 'testa@idir' }],
    form: [{ id: 'a9ac13d3-340d-4b73-8920-8c8776b4eeca', name: 'FisheriesAA', description: '', active: true, labels: null }],
  };

  const req = {
    params: {},
    body: { submissionIds: ['ac4ef441-43b1-414a-a0d4-1e2f67c2a745', '0715b1ac-4069-4778-a868-b4f71fdea18d'] },
    currentUser: {},
    headers: {},
  };
  it('should call deleteMultipleSubmissions service in controller', async () => {
    service.deleteMultipleSubmissions = jest.fn().mockReturnValue(returnValue);
    await controller.deleteMultipleSubmissions(req, {}, jest.fn());

    expect(service.deleteMultipleSubmissions).toBeCalledTimes(1);
    expect(service.deleteMultipleSubmissions).toBeCalledWith(req.body.submissionIds, req.currentUser);
  });
});

describe('restoreMultipleSubmissions', () => {
  const returnValue = {
    submission: [
      { id: 'ac4ef441-43b1-414a-a0d4-1e2f67c2a745', formVersionId: '8d8e24ce-326f-4536-9100-a0844c27d5a0', confirmationId: 'AC4EF441', draft: false, deleted: false },
      { id: '0715b1ac-4069-4778-a868-b4f71fdea18d', formVersionId: '8d8e24ce-326f-4536-9100-a0844c27d5a0', confirmationId: '0715B1AC', draft: false, deleted: false },
    ],
    version: [{ id: '8d8e24ce-326f-4536-9100-a0844c27d5a0', formId: 'a9ac13d3-340d-4b73-8920-8c8776b4eeca', version: 1, schema: {}, createdBy: 'testa@idir' }],
    form: [{ id: 'a9ac13d3-340d-4b73-8920-8c8776b4eeca', name: 'FisheriesAA', description: '', active: true, labels: null }],
  };

  const req = {
    params: {},
    body: { submissionIds: ['ac4ef441-43b1-414a-a0d4-1e2f67c2a745', '0715b1ac-4069-4778-a868-b4f71fdea18d'] },
    currentUser: {},
    headers: {},
  };
  it('should call restoreMultipleSubmissions service in controller', async () => {
    service.restoreMultipleSubmissions = jest.fn().mockReturnValue(returnValue);
    await controller.restoreMultipleSubmissions(req, {}, jest.fn());

    expect(service.restoreMultipleSubmissions).toBeCalledTimes(1);
    expect(service.restoreMultipleSubmissions).toBeCalledWith(req.body.submissionIds, req.currentUser);
  });
});

describe('submitterRevision', () => {
  const submissionId = 'ac4ef441-43b1-414a-a0d4-1e2f67c2a745';
  const currentUser = { id: 'user-123', username: 'test@idir' };

  describe('checkSubmitterRevision', () => {
    const req = {
      params: { formSubmissionId: submissionId },
      currentUser: currentUser,
    };

    it('should call checkSubmitterRevision service and return 200 with canRevise true', async () => {
      const returnValue = { canRevise: true };
      service.checkSubmitterRevision = jest.fn().mockReturnValue(returnValue);
      const { res, next } = getMockRes();

      await controller.checkSubmitterRevision(req, res, next);

      expect(service.checkSubmitterRevision).toBeCalledTimes(1);
      expect(service.checkSubmitterRevision).toBeCalledWith(submissionId, currentUser);
      expect(res.status).toBeCalledWith(200);
      expect(res.json).toBeCalledWith(returnValue);
      expect(next).not.toBeCalled();
    });

    it('should call checkSubmitterRevision service and return 200 with canRevise false', async () => {
      const returnValue = { canRevise: false };
      service.checkSubmitterRevision = jest.fn().mockReturnValue(returnValue);
      const { res, next } = getMockRes();

      await controller.checkSubmitterRevision(req, res, next);

      expect(service.checkSubmitterRevision).toBeCalledTimes(1);
      expect(service.checkSubmitterRevision).toBeCalledWith(submissionId, currentUser);
      expect(res.status).toBeCalledWith(200);
      expect(res.json).toBeCalledWith(returnValue);
      expect(next).not.toBeCalled();
    });

    it('should handle service error and call next with error', async () => {
      const error = new Error('Service error');
      service.checkSubmitterRevision = jest.fn().mockRejectedValue(error);
      const { res, next } = getMockRes();

      await controller.checkSubmitterRevision(req, res, next);

      expect(service.checkSubmitterRevision).toBeCalledTimes(1);
      expect(service.checkSubmitterRevision).toBeCalledWith(submissionId, currentUser);
      expect(res.status).not.toBeCalled();
      expect(res.json).not.toBeCalled();
      expect(next).toBeCalledWith(error);
    });
  });

  describe('performSubmitterRevision', () => {
    const req = {
      params: { formSubmissionId: submissionId },
      currentUser: currentUser,
    };

    it('should call performSubmitterRevision service and return 200 with success', async () => {
      const returnValue = { success: true, message: 'Revision initiated successfully' };
      service.performSubmitterRevision = jest.fn().mockReturnValue(returnValue);
      const { res, next } = getMockRes();

      await controller.performSubmitterRevision(req, res, next);

      expect(service.performSubmitterRevision).toBeCalledTimes(1);
      expect(service.performSubmitterRevision).toBeCalledWith(submissionId, currentUser);
      expect(res.status).toBeCalledWith(200);
      expect(res.json).toBeCalledWith(returnValue);
      expect(next).not.toBeCalled();
    });

    it('should handle service error and call next with error', async () => {
      const error = new Error('Service error');
      service.performSubmitterRevision = jest.fn().mockRejectedValue(error);
      const { res, next } = getMockRes();

      await controller.performSubmitterRevision(req, res, next);

      expect(service.performSubmitterRevision).toBeCalledTimes(1);
      expect(service.performSubmitterRevision).toBeCalledWith(submissionId, currentUser);
      expect(res.status).not.toBeCalled();
      expect(res.json).not.toBeCalled();
      expect(next).toBeCalledWith(error);
    });

    it('should handle bad request by passing error to next', async () => {
      const error = new Error('Bad request');
      error.status = 400;
      service.performSubmitterRevision = jest.fn().mockRejectedValue(error);
      const { res, next } = getMockRes();

      await controller.performSubmitterRevision(req, res, next);

      expect(service.performSubmitterRevision).toBeCalledTimes(1);
      expect(service.performSubmitterRevision).toBeCalledWith(submissionId, currentUser);
      expect(res.status).not.toBeCalled();
      expect(res.json).not.toBeCalled();
      expect(next).toBeCalledWith(error);
    });
  });
});
