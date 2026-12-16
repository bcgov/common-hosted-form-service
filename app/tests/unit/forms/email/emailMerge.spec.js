const nunjucks = require('nunjucks');

const chesService = require('../../../../src/components/chesService');
const emailService = require('../../../../src/forms/email/emailService');
const attachmentStrategy = require('../../../../src/forms/feature/submitToEmail/delivery/attachmentStrategy');
const linkStrategy = require('../../../../src/forms/feature/submitToEmail/delivery/linkStrategy');
const formService = require('../../../../src/forms/form/service');

const name = 'Q&A {{ year }} {# draft #}';
const form = {
  id: 'form-1',
  name,
  description: 'Description',
  identityProviders: [{ idp: 'idir' }],
  sendSubmissionReceivedEmail: true,
  submissionReceivedEmails: ['a@b.com'],
};
const submission = { id: 'submission-1', confirmationId: 'ABC123' };
const recipient = { to: 'a@b.com', priority: 'normal' };

// Renders each context the way CHES renders a merge request.
const renderMerge = (request) =>
  request.contexts.map(({ context }) => ({
    subject: nunjucks.renderString(request.subject, context),
    body: nunjucks.renderString(request.body, context),
  }));

const sendPackageLink = () => {
  const { configData, contexts } = linkStrategy.buildEmail({ form, submission: { submission }, recipients: ['a@b.com'], fileId: 'file-1' });
  return emailService._sendEmailTemplate(configData, contexts);
};

const sendPackageAttachments = async () => {
  const report = { filename: 'report.pdf', buffer: Buffer.from('report') };
  const { configData, contexts } = await attachmentStrategy.prepare({ form, submission: { submission }, report, files: [], recipients: ['a@b.com'] });
  return emailService._sendEmailTemplate(configData, contexts);
};

beforeEach(() => {
  jest.spyOn(chesService, 'merge').mockResolvedValue({});
  jest.spyOn(formService, 'readForm').mockResolvedValue(form);
  jest.spyOn(formService, 'readSubmission').mockResolvedValue(submission);
  jest.spyOn(formService, 'readEmailTemplate').mockImplementation(async (formId, type) => formService._getDefaultEmailTemplate(formId, type));
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('merged email subjects', () => {
  it.each([
    ['submission received', () => emailService.submissionReceived(form.id, submission.id, recipient, 'referer'), `${name} Submission`],
    ['submission export', () => emailService.submissionExportLink(form.id, recipient, 'file-1'), `CHEFS: ${name} submissions export`],
    // Handlebars HTML-escapes the confirmation subject.
    ['submission confirmation', () => emailService.submissionConfirmation(form.id, submission.id, recipient, 'referer'), 'Q&amp;A {{ year }} {# draft #} Accepted'],
    ['submission package link', sendPackageLink, `${name} Submission`],
    ['submission package attachments', sendPackageAttachments, `${name} Submission`],
  ])('%s keeps template syntax in the form name as text', async (_type, send, subject) => {
    await send();

    expect(chesService.merge).toBeCalledTimes(1);
    const rendered = renderMerge(chesService.merge.mock.calls[0][0]);
    expect(rendered).toHaveLength(1);
    expect(rendered[0].subject).toBe(subject);
    expect(rendered[0].body).toContain('{{ year }} {# draft #}');
  });
});
