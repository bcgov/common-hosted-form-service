const chesService = require('../../../../src/components/chesService');
const emailService = require('../../../../src/forms/email/emailService');
const formService = require('../../../../src/forms/form/service');
const fs = require('fs');
const mockedReadFileSync = jest.spyOn(fs, 'readFileSync');

const referer = 'https://submit.digital.gov.bc.ca';

describe('_mergeEmailTemplate', () => {
  it('should merge two html files', () => {
    mockedReadFileSync.mockReturnValueOnce('<!-- BODY END -->').mockReturnValueOnce('<h1>New Body</h1>');

    const result = emailService._mergeEmailTemplate('test-file.html');

    expect(result).toMatch('<h1>New Body</h1><!-- BODY END -->');
    mockedReadFileSync.mockRestore();
  });
});

describe('_sendEmailTemplate', () => {
  const configData = {
    assignmentNotificationEmail: 'a@b.com',
    body: {
      to: 'c@d.com',
    },
    form: {
      showSubmissionConfirmation: 'confirmation',
      submissionReceivedEmails: ['x@y.com', 'a@b.com'],
    },
    subject: 'Subject',
  };

  beforeEach(() => {
    mockedReadFileSync.mockReturnValueOnce('<!-- BODY END -->').mockReturnValueOnce('<h1>New Body</h1>');
  });

  afterEach(() => {
    mockedReadFileSync.mockRestore();
  });

  it('should call chesService to send an email with type sendStatusAssigned', async () => {
    chesService.merge = jest.fn().mockReturnValue('sent');
    emailService._mergeEmailTemplate = jest.fn().mockReturnValue('merged');

    const result = await emailService._sendEmailTemplate(configData, [{ to: ['a@b.com'] }]);

    expect(result).toBe('sent');
    expect(chesService.merge).toBeCalledTimes(1);
  });

  it('should call chesService to send an email with type sendSubmissionConfirmation', async () => {
    chesService.merge = jest.fn().mockReturnValue('sent');
    emailService._mergeEmailTemplate = jest.fn().mockReturnValue('merged');

    const result = await emailService._sendEmailTemplate(configData, [{ to: ['a@b.com'] }]);

    expect(result).toBe('sent');
    expect(chesService.merge).toBeCalledTimes(1);
  });

  it('should call chesService to send an email with type sendSubmissionReceived', async () => {
    chesService.merge = jest.fn().mockReturnValue('sent');
    emailService._mergeEmailTemplate = jest.fn().mockReturnValue('merged');

    const result = await emailService._sendEmailTemplate(configData, [{ to: ['a@b.com'] }]);

    expect(result).toBe('sent');
    expect(chesService.merge).toBeCalledTimes(1);
  });

  it('should trim addresses and drop blank ones and contexts left without recipients', async () => {
    chesService.merge = jest.fn().mockReturnValue('sent');
    emailService._mergeEmailTemplate = jest.fn().mockReturnValue('merged');

    await emailService._sendEmailTemplate(configData, [{ context: { n: 1 }, to: [' a@b.com ', '', null] }, { context: { n: 2 }, to: ['  '] }, { context: { n: 3 } }]);

    expect(chesService.merge).toBeCalledWith(expect.objectContaining({ contexts: [{ context: { n: 1, subject: 'Subject' }, to: ['a@b.com'] }] }));
  });

  it('should skip chesService when no context has a recipient', async () => {
    chesService.merge = jest.fn().mockReturnValue('sent');
    emailService._mergeEmailTemplate = jest.fn().mockReturnValue('merged');

    const result = await emailService._sendEmailTemplate(configData, [{ to: [] }, { to: [' '] }]);

    expect(result).toEqual({});
    expect(chesService.merge).not.toBeCalled();
  });

  it('should pass non-string recipients through for chesService to reject', async () => {
    chesService.merge = jest.fn().mockReturnValue('sent');
    emailService._mergeEmailTemplate = jest.fn().mockReturnValue('merged');

    await emailService._sendEmailTemplate(configData, [{ to: [['a@b.com'], 1] }]);

    expect(chesService.merge).toBeCalledWith(expect.objectContaining({ contexts: [{ context: { subject: 'Subject' }, to: [['a@b.com'], 1] }] }));
  });

  describe('subject', () => {
    beforeEach(() => {
      jest.spyOn(chesService, 'merge').mockResolvedValue('sent');
      jest.spyOn(emailService, '_mergeEmailTemplate').mockReturnValue('merged');
    });

    afterEach(() => {
      jest.restoreAllMocks();
    });

    it('should send the subject in each context', async () => {
      await emailService._sendEmailTemplate({ ...configData, subject: 'Form A Submission' }, [{ context: { n: 1, subject: 'Other' }, to: ['a@b.com'] }, { to: ['c@d.com'] }]);

      expect(chesService.merge).toBeCalledWith(
        expect.objectContaining({
          subject: '{{ subject | safe }}',
          contexts: [
            { context: { n: 1, subject: 'Form A Submission' }, to: ['a@b.com'] },
            { context: { subject: 'Form A Submission' }, to: ['c@d.com'] },
          ],
        })
      );
    });

    it('should send the subject unchanged', async () => {
      await emailService._sendEmailTemplate({ ...configData, subject: '  Form A  Submission ' }, [{ to: ['a@b.com'] }]);

      expect(chesService.merge.mock.calls[0][0].contexts[0].context.subject).toBe('  Form A  Submission ');
    });

    it.each(['', ' ', undefined, null])('should not send an email with subject %p', async (subject) => {
      await expect(emailService._sendEmailTemplate({ ...configData, subject }, [{ to: ['a@b.com'] }])).rejects.toMatchObject({
        status: 422,
        detail: 'Email subject is empty',
      });

      expect(chesService.merge).not.toBeCalled();
    });

    it('should skip a blank subject when no context has a recipient', async () => {
      const result = await emailService._sendEmailTemplate({ ...configData, subject: '' }, [{ to: [' '] }]);

      expect(result).toEqual({});
      expect(chesService.merge).not.toBeCalled();
    });
  });
});

describe('public methods', () => {
  const currentStatus = {
    submissionId: '456',
    formSubmissionId: '123',
  };
  const form = {
    id: 'xxx-yyy',
    showSubmissionConfirmation: true,
    name: '123',
    sendSubmissionReceivedEmail: true,
    submissionReceivedEmails: ['a@b.com', 'z@y.com'],
    identityProviders: [
      {
        idp: 'public',
      },
    ],
  };
  const form_idir = {
    ...form,
    identityProviders: [
      {
        idp: 'idir',
      },
    ],
  };
  const submission = {
    confirmationId: 'abc',
    id: '123',
    submission: {
      data: {
        problem: 'Testing',
      },
    },
  };
  const assignmentNotificationEmail = 'x@y.com';
  const emailArray = ['x@y.com'];
  const body = { to: 'a@b.com' };
  const body_high = { priority: 'high', to: 'a@b.com' };
  const body_low = { priority: 'low', to: 'a@b.com' };
  const body_normal = { priority: 'normal', to: 'a@b.com' };
  const emailContent = 'Email Content';
  const baseUrl = 'http://localhost:5173/app';
  const allFormSubmissionUrl = `${baseUrl}/user/submissions?f=xxx-yyy`;

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('statusAssigned should call send a status email', async () => {
    formService.readForm = jest.fn().mockReturnValue(form);
    formService.readSubmission = jest.fn().mockReturnValue(submission);
    emailService._sendEmailTemplate = jest.fn().mockReturnValue('ret');
    const result = await emailService.statusAssigned('123', currentStatus, assignmentNotificationEmail, emailContent, referer);
    const configData = {
      bodyTemplate: 'send-status-assigned-email-body.html',
      title: `${form.name} Submission Assignment`,
      subject: 'Form Submission Assignment',
      messageLinkText: `You have been assigned to a ${form.name} submission. Please login to review it.`,
      priority: 'normal',
      form,
    };

    const contexts = [
      {
        context: {
          allFormSubmissionUrl: allFormSubmissionUrl,
          confirmationNumber: 'abc',
          form: form,
          messageLinkText: 'You have been assigned to a 123 submission. Please login to review it.',
          messageLinkUrl: `${baseUrl}/form/view?s=123`,
          emailContent: 'Email Content',
          title: '123 Submission Assignment',
        },
        to: ['x@y.com'],
      },
    ];

    expect(result).toEqual('ret');
    expect(emailService._sendEmailTemplate).toBeCalledTimes(1);
    expect(emailService._sendEmailTemplate).toBeCalledWith(configData, contexts);
  });

  it('statusRevising should send a status email', async () => {
    formService.readForm = jest.fn().mockReturnValue(form);
    formService.readSubmission = jest.fn().mockReturnValue(submission);
    emailService._sendEmailTemplate = jest.fn().mockReturnValue('ret');
    const result = await emailService.statusRevising('123', currentStatus, emailArray, emailContent, referer);
    const configData = {
      bodyTemplate: 'send-status-revising-email-body.html',
      title: `${form.name} Submission Revision Requested`,
      subject: 'Form Submission Revision Request',
      messageLinkText: `You have been asked to revise a ${form.name} submission. Please login to review it.`,
      priority: 'normal',
      form,
    };

    const contexts = [
      {
        context: {
          allFormSubmissionUrl: allFormSubmissionUrl,
          confirmationNumber: 'abc',
          form: form,
          messageLinkText: `You have been asked to revise a ${form.name} submission. Please login to review it.`,
          messageLinkUrl: `${baseUrl}/user/view?s=${form.name}`,
          emailContent: 'Email Content',
          title: `${form.name} Submission Revision Requested`,
        },
        to: ['x@y.com'],
      },
    ];

    expect(result).toEqual('ret');
    expect(emailService._sendEmailTemplate).toBeCalledTimes(1);
    expect(emailService._sendEmailTemplate).toBeCalledWith(configData, contexts);
  });

  it('statusCompleted should send a status email', async () => {
    formService.readForm = jest.fn().mockReturnValue(form);
    formService.readSubmission = jest.fn().mockReturnValue(submission);
    emailService._sendEmailTemplate = jest.fn().mockReturnValue('ret');
    const result = await emailService.statusCompleted('123', currentStatus, emailArray, emailContent, referer);
    const configData = {
      bodyTemplate: 'submission-completed.html',
      title: `${form.name} Has Been Completed`,
      subject: 'Form Has Been Completed',
      messageLinkText: `Your submission from ${form.name} has been Completed.`,
      priority: 'normal',
      form,
    };

    const contexts = [
      {
        context: {
          allFormSubmissionUrl: allFormSubmissionUrl,
          confirmationNumber: 'abc',
          form: form,
          messageLinkText: `Your submission from ${form.name} has been Completed.`,
          messageLinkUrl: `${baseUrl}/user/view?s=${form.name}`,
          emailContent: 'Email Content',
          title: `${form.name} Has Been Completed`,
        },
        to: ['x@y.com'],
      },
    ];

    expect(result).toEqual('ret');
    expect(emailService._sendEmailTemplate).toBeCalledTimes(1);
    expect(emailService._sendEmailTemplate).toBeCalledWith(configData, contexts);
  });

  it('submissionConfirmation should send login email for idir', async () => {
    formService.readEmailTemplate = jest.fn().mockReturnValue({
      body: 'Thank you for your {{form.name}} submission. You can view your submission details by visiting the following links:',
      subject: '{{form.name}} Accepted',
      title: '{{form.name}} Accepted',
    });
    formService.readForm = jest.fn().mockReturnValue(form_idir);
    formService.readSubmission = jest.fn().mockReturnValue(submission);
    emailService._sendEmailTemplate = jest.fn().mockReturnValue('ret');

    const result = await emailService.submissionConfirmation(form_idir.id, submission.id, body_low, referer);

    const configData = {
      bodyTemplate: 'submission-received-confirmation-login.html',
      subject: `${form_idir.name} Accepted`,
      priority: 'low',
      messageLinkText: `Thank you for your ${form_idir.name} submission. You can view your submission details by visiting the following links:`,
      title: `${form_idir.name} Accepted`,
      form: { ...form_idir },
    };

    const contexts = [
      {
        context: {
          allFormSubmissionUrl: allFormSubmissionUrl,
          confirmationNumber: 'abc',
          form: form_idir,
          messageLinkText: `Thank you for your ${form_idir.name} submission. You can view your submission details by visiting the following links:`,
          messageLinkUrl: `${baseUrl}/form/success?s=${form_idir.name}`,
          emailContent: undefined,
          title: `${form_idir.name} Accepted`,
        },
        to: ['a@b.com'],
      },
    ];

    expect(result).toEqual('ret');
    expect(formService.readForm).toBeCalledTimes(1);
    expect(formService.readForm).toBeCalledWith(form_idir.id);
    expect(formService.readSubmission).toBeCalledTimes(1);
    expect(formService.readSubmission).toBeCalledWith(submission.id);
    expect(emailService._sendEmailTemplate).toBeCalledTimes(1);
    expect(emailService._sendEmailTemplate).toBeCalledWith(configData, contexts);
  });

  it('submissionConfirmation should send a low priority email', async () => {
    formService.readEmailTemplate = jest.fn().mockReturnValue({
      body: 'Thank you for your {{form.name}} submission. You can view your submission details by visiting the following links:',
      subject: '{{form.name}} Accepted',
      title: '{{form.name}} Accepted',
    });
    formService.readForm = jest.fn().mockReturnValue(form);
    formService.readSubmission = jest.fn().mockReturnValue(submission);
    emailService._sendEmailTemplate = jest.fn().mockReturnValue('ret');

    const result = await emailService.submissionConfirmation(form.id, submission.id, body_low, referer);

    const configData = {
      bodyTemplate: 'submission-received-confirmation-public.html',
      subject: `${form.name} Accepted`,
      priority: 'low',
      messageLinkText: `Thank you for your ${form.name} submission. You can view your submission details by visiting the following links:`,
      title: `${form.name} Accepted`,
      form,
    };

    const contexts = [
      {
        context: {
          allFormSubmissionUrl: allFormSubmissionUrl,
          confirmationNumber: 'abc',
          form: form,
          messageLinkText: `Thank you for your ${form.name} submission. You can view your submission details by visiting the following links:`,
          messageLinkUrl: `${baseUrl}/form/success?s=${form.name}`,
          emailContent: undefined,
          title: `${form.name} Accepted`,
        },
        to: ['a@b.com'],
      },
    ];

    expect(result).toEqual('ret');
    expect(formService.readForm).toBeCalledTimes(1);
    expect(formService.readForm).toBeCalledWith(form.id);
    expect(formService.readSubmission).toBeCalledTimes(1);
    expect(formService.readSubmission).toBeCalledWith(submission.id);
    expect(emailService._sendEmailTemplate).toBeCalledTimes(1);
    expect(emailService._sendEmailTemplate).toBeCalledWith(configData, contexts);
  });

  it('submissionConfirmation should send a normal priority email', async () => {
    formService.readEmailTemplate = jest.fn().mockReturnValue({
      body: 'Thank you for your {{form.name}} submission. You can view your submission details by visiting the following links:',
      subject: '{{form.name}} Accepted',
      title: '{{form.name}} Accepted',
    });
    formService.readForm = jest.fn().mockReturnValue(form);
    formService.readSubmission = jest.fn().mockReturnValue(submission);
    emailService._sendEmailTemplate = jest.fn().mockReturnValue('ret');

    const result = await emailService.submissionConfirmation(form.id, submission.id, body_normal, referer);

    const configData = {
      bodyTemplate: 'submission-received-confirmation-public.html',
      subject: `${form.name} Accepted`,
      priority: 'normal',
      messageLinkText: `Thank you for your ${form.name} submission. You can view your submission details by visiting the following links:`,
      title: `${form.name} Accepted`,
      form,
    };

    const contexts = [
      {
        context: {
          allFormSubmissionUrl: allFormSubmissionUrl,
          confirmationNumber: 'abc',
          form: form,
          messageLinkText: `Thank you for your ${form.name} submission. You can view your submission details by visiting the following links:`,
          messageLinkUrl: `${baseUrl}/form/success?s=${form.name}`,
          emailContent: undefined,
          title: `${form.name} Accepted`,
        },
        to: ['a@b.com'],
      },
    ];

    expect(result).toEqual('ret');
    expect(formService.readForm).toBeCalledTimes(1);
    expect(formService.readForm).toBeCalledWith(form.id);
    expect(formService.readSubmission).toBeCalledTimes(1);
    expect(formService.readSubmission).toBeCalledWith(submission.id);
    expect(emailService._sendEmailTemplate).toBeCalledTimes(1);
    expect(emailService._sendEmailTemplate).toBeCalledWith(configData, contexts);
  });

  it('submissionConfirmation should send a high priority email', async () => {
    formService.readEmailTemplate = jest.fn().mockReturnValue({
      body: 'Thank you for your {{form.name}} submission. You can view your submission details by visiting the following links:',
      subject: '{{form.name}} Accepted',
      title: '{{form.name}} Accepted',
    });
    formService.readForm = jest.fn().mockReturnValue(form);
    formService.readSubmission = jest.fn().mockReturnValue(submission);
    emailService._sendEmailTemplate = jest.fn().mockReturnValue('ret');

    const result = await emailService.submissionConfirmation(form.id, submission.id, body_high, referer);

    const configData = {
      bodyTemplate: 'submission-received-confirmation-public.html',
      subject: `${form.name} Accepted`,
      priority: 'high',
      messageLinkText: `Thank you for your ${form.name} submission. You can view your submission details by visiting the following links:`,
      title: `${form.name} Accepted`,
      form,
    };

    const contexts = [
      {
        context: {
          allFormSubmissionUrl: allFormSubmissionUrl,
          confirmationNumber: 'abc',
          form: form,
          messageLinkText: `Thank you for your ${form.name} submission. You can view your submission details by visiting the following links:`,
          messageLinkUrl: `${baseUrl}/form/success?s=${form.name}`,
          emailContent: undefined,
          title: `${form.name} Accepted`,
        },
        to: ['a@b.com'],
      },
    ];

    expect(result).toEqual('ret');
    expect(formService.readForm).toBeCalledTimes(1);
    expect(formService.readForm).toBeCalledWith(form.id);
    expect(formService.readSubmission).toBeCalledTimes(1);
    expect(formService.readSubmission).toBeCalledWith(submission.id);
    expect(emailService._sendEmailTemplate).toBeCalledTimes(1);
    expect(emailService._sendEmailTemplate).toBeCalledWith(configData, contexts);
  });

  it('submissionConfirmation should send an email without submission fields', async () => {
    formService.readEmailTemplate = jest.fn().mockReturnValue({
      body: 'Thank you for your {{form.name}} submission regarding {{problem}}. You can view your submission details by visiting the following links:',
      subject: '{{form.name}} Accepted',
      title: '{{form.name}} Accepted',
    });
    formService.readForm = jest.fn().mockReturnValue(form);
    formService.readSubmission = jest.fn().mockReturnValue(submission);
    emailService._sendEmailTemplate = jest.fn().mockReturnValue('ret');

    const result = await emailService.submissionConfirmation(form.id, submission.id, body_normal, referer);

    const configData = {
      bodyTemplate: 'submission-received-confirmation-public.html',
      subject: `${form.name} Accepted`,
      priority: 'normal',
      messageLinkText: `Thank you for your ${form.name} submission regarding . You can view your submission details by visiting the following links:`,
      title: `${form.name} Accepted`,
      form,
    };

    const contexts = [
      {
        context: {
          allFormSubmissionUrl: allFormSubmissionUrl,
          confirmationNumber: 'abc',
          form: form,
          messageLinkText: `Thank you for your ${form.name} submission regarding . You can view your submission details by visiting the following links:`,
          messageLinkUrl: `${baseUrl}/form/success?s=${form.name}`,
          emailContent: undefined,
          title: `${form.name} Accepted`,
        },
        to: ['a@b.com'],
      },
    ];

    expect(result).toEqual('ret');
    expect(formService.readForm).toBeCalledTimes(1);
    expect(formService.readForm).toBeCalledWith(form.id);
    expect(formService.readSubmission).toBeCalledTimes(1);
    expect(formService.readSubmission).toBeCalledWith(submission.id);
    expect(emailService._sendEmailTemplate).toBeCalledTimes(1);
    expect(emailService._sendEmailTemplate).toBeCalledWith(configData, contexts);
  });

  it('submissionConfirmation should produce errors on failure', async () => {
    formService.readEmailTemplate = jest.fn().mockRejectedValue(new Error('SQL Error'));
    formService.readForm = jest.fn().mockReturnValue(form);
    formService.readSubmission = jest.fn().mockReturnValue(submission);
    emailService._sendEmailTemplate = jest.fn().mockReturnValue('ret');

    await expect(emailService.submissionConfirmation(form.id, submission.id, body_normal, referer)).rejects.toThrow();
  });

  it('submissionReceived should call send a submission email', async () => {
    formService.readForm = jest.fn().mockReturnValue(form);
    formService.readSubmission = jest.fn().mockReturnValue(submission);
    emailService._sendEmailTemplate = jest.fn().mockReturnValue('ret');

    const result = await emailService.submissionReceived(form.id, submission.id, body, referer);

    const configData = {
      bodyTemplate: 'submission-confirmation.html',
      title: `${form.name} Submission`,
      subject: `${form.name} Submission`,
      messageLinkText: `There is a new ${form.name} submission. Please login to review it.`,
      priority: 'normal',
      body,
      form,
    };

    const contexts = [
      {
        context: {
          allFormSubmissionUrl: allFormSubmissionUrl,
          confirmationNumber: 'abc',
          form: form,
          messageLinkText: `There is a new ${form.name} submission. Please login to review it.`,
          messageLinkUrl: `${baseUrl}/form/view?s=${form.name}`,
          emailContent: undefined,
          title: `${form.name} Submission`,
        },
        to: ['a@b.com', 'z@y.com'],
      },
    ];

    expect(result).toEqual('ret');
    expect(formService.readForm).toBeCalledTimes(1);
    expect(formService.readForm).toBeCalledWith(form.id);
    expect(formService.readSubmission).toBeCalledTimes(1);
    expect(formService.readSubmission).toBeCalledWith(submission.id);
    expect(emailService._sendEmailTemplate).toBeCalledTimes(1);
    expect(form.submissionReceivedEmails).toBeInstanceOf(Array);
    expect(emailService._sendEmailTemplate).toBeCalledWith(configData, contexts);
  });

  it('submissionUnassigned should send a uninvited email', async () => {
    formService.readForm = jest.fn().mockReturnValue(form);
    formService.readSubmission = jest.fn().mockReturnValue(submission);
    emailService._sendEmailTemplate = jest.fn().mockReturnValue('ret');

    const result = await emailService.submissionUnassigned(form.id, currentStatus, assignmentNotificationEmail, referer);

    const configData = {
      bodyTemplate: 'submission-unassigned.html',
      title: `Uninvited From ${form.name} Draft`,
      subject: 'Uninvited From Submission Draft',
      messageLinkText: `You have been uninvited from ${form.name} submission draft.`,
      priority: 'normal',
      form,
    };

    const contexts = [
      {
        context: {
          allFormSubmissionUrl: allFormSubmissionUrl,
          confirmationNumber: 'abc',
          form: form,
          messageLinkText: `You have been uninvited from ${form.name} submission draft.`,
          messageLinkUrl: `${baseUrl}/user/view?s=${form.name}`,
          emailContent: undefined,
          title: `Uninvited From ${form.name} Draft`,
        },
        to: ['x@y.com'],
      },
    ];

    expect(result).toEqual('ret');
    expect(formService.readForm).toBeCalledTimes(1);
    expect(formService.readForm).toBeCalledWith(form.id);
    expect(emailService._sendEmailTemplate).toBeCalledTimes(1);
    expect(emailService._sendEmailTemplate).toBeCalledWith(configData, contexts);
  });

  it('submissionAssigned should send a uninvited email', async () => {
    formService.readForm = jest.fn().mockReturnValue(form);
    formService.readSubmission = jest.fn().mockReturnValue(submission);
    emailService._sendEmailTemplate = jest.fn().mockReturnValue('ret');

    const result = await emailService.submissionAssigned(form.id, currentStatus, assignmentNotificationEmail, referer);

    const configData = {
      bodyTemplate: 'submission-assigned.html',
      title: `Invited to ${form.name} Draft`,
      subject: 'Invited to Submission Draft',
      messageLinkText: `You have been invited to a ${form.name} submission draft. You can review your submission draft details by visiting the following links:`,
      priority: 'normal',
      form,
    };

    const contexts = [
      {
        context: {
          allFormSubmissionUrl: allFormSubmissionUrl,
          confirmationNumber: 'abc',
          form: form,
          messageLinkText: `You have been invited to a ${form.name} submission draft. You can review your submission draft details by visiting the following links:`,
          messageLinkUrl: `${baseUrl}/user/view?s=${form.name}`,
          emailContent: undefined,
          title: `Invited to ${form.name} Draft`,
        },
        to: ['x@y.com'],
      },
    ];

    expect(result).toEqual('ret');
    expect(formService.readForm).toBeCalledTimes(1);
    expect(formService.readForm).toBeCalledWith(form.id);
    expect(formService.readSubmission).toBeCalledTimes(1);
    expect(formService.readSubmission).toBeCalledWith(currentStatus.formSubmissionId);
    expect(emailService._sendEmailTemplate).toBeCalledTimes(1);
    expect(emailService._sendEmailTemplate).toBeCalledWith(configData, contexts);
  });
});
