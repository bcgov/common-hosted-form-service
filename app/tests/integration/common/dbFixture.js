const Knex = require('knex');
const { Model } = require('objection');
const uuid = require('uuid');

const knexfile = require('../../../knexfile');

//
// Shared setup for specs that run against a real, migrated Postgres. See
// tests/integration/forms/file/fileRead.spec.js for how to run them.
//
// Specs write rows, so connect() refuses a non-local database host unless
// CHEFS_IT_ALLOW_DB=true is set. Rows hang off forms and users whose
// createdBy starts with a spec's prefix, and removeRows() deletes them.
//

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1']);

const connect = () => {
  const host = knexfile.connection?.host;
  if (!LOCAL_HOSTS.has(host) && process.env.CHEFS_IT_ALLOW_DB !== 'true') {
    throw new Error(`Refusing to write test rows to database host "${host}". Use a local database or set CHEFS_IT_ALLOW_DB=true.`);
  }

  const knex = Knex(knexfile);
  Model.knex(knex);
  return knex;
};

const newTag = (prefix) => `${prefix}${uuid.v4().slice(0, 8)}`;

/**
 * Inserts an active form with its identity providers and a published version.
 *
 * @returns {Promise<{formId: string, versionId: string}>}
 */
const insertForm = async (knex, tag, { idps = ['public'], schema = { components: [] }, ...columns } = {}) => {
  const formId = uuid.v4();
  const versionId = uuid.v4();

  await knex('form').insert({ id: formId, name: `${tag}-form`, createdBy: tag, ...columns });
  await knex('form_identity_provider').insert(idps.map((code) => ({ id: uuid.v4(), formId, code, createdBy: tag })));
  await knex('form_version').insert({ id: versionId, formId, version: 1, published: true, schema: JSON.stringify(schema), createdBy: tag });

  return { formId, versionId };
};

/**
 * Inserts a submission on a form version.
 *
 * @returns {Promise<string>} the submission id.
 */
const insertSubmission = async (knex, tag, versionId, { data = {}, ...columns } = {}) => {
  const id = uuid.v4();

  await knex('form_submission').insert({
    id,
    formVersionId: versionId,
    confirmationId: id.slice(0, 8).toUpperCase(),
    submission: JSON.stringify({ data }),
    createdBy: tag,
    ...columns,
  });

  return id;
};

// Verified token payloads, shaped for the real token maps.
const idirPayload = (idp) => (user) => ({ identity_provider: idp, idir_user_guid: user.guid, idir_username: user.username, name: user.username, email: user.email });
const TOKEN_PAYLOADS = {
  idir: idirPayload('idir'),
  azureidir: idirPayload('azureidir'),
  'bceid-basic': (user) => ({ identity_provider: 'bceidbasic', bceid_user_guid: user.guid, bceid_username: user.username, name: user.username, email: user.email }),
};

/**
 * Inserts a user who signs in with the given identity provider.
 *
 * @returns {Promise<object>} the user, with `usernameIdp` and the `payload` of a verified token.
 */
const insertUser = async (knex, tag, key, idpCode = 'idir') => {
  const guid = uuid.v4();
  const user = { id: uuid.v4(), guid, idpCode, username: `${tag}-${key}`, email: `${tag}-${key}@example.com` };

  await knex('user').insert({
    id: user.id,
    idpUserId: guid,
    keycloakId: guid,
    username: user.username,
    fullName: key,
    email: user.email,
    idpCode,
    createdBy: tag,
  });

  return { ...user, usernameIdp: `${user.username}@${idpCode}`, payload: TOKEN_PAYLOADS[idpCode](user) };
};

// Deletes the rows of every form and user whose createdBy starts with
// `prefix`. Each step runs even if an earlier one fails, and the failures are
// reported together.
const removeRows = async (knex, prefix) => {
  const formIds = (await knex('form').select('id').where('createdBy', 'like', `${prefix}%`)).map((r) => r.id);
  const versionIds = (await knex('form_version').select('id').whereIn('formId', formIds)).map((r) => r.id);
  const submissionIds = (await knex('form_submission').select('id').whereIn('formVersionId', versionIds)).map((r) => r.id);
  const userIds = (await knex('user').select('id').where('createdBy', 'like', `${prefix}%`)).map((r) => r.id);

  const steps = [
    () => knex('form_submission_status').whereIn('submissionId', submissionIds).del(),
    () => knex('form_submission_user').whereIn('formSubmissionId', submissionIds).del(),
    () => knex('form_submission').whereIn('id', submissionIds).del(),
    () => knex('form_submission_audit').whereIn('submissionId', submissionIds).del(),
    () => knex('form_document_generation').whereIn('formId', formIds).del(),
    () => knex('feature_flag_form').whereIn('formId', formIds).del(),
    () => knex('document_template').whereIn('formId', formIds).del(),
    () => knex('external_api').whereIn('formId', formIds).del(),
    () => knex('form_api_key').whereIn('formId', formIds).del(),
    () => knex('form_api_key_audit').whereIn('formId', formIds).del(),
    () => knex('form_group').whereIn('formId', formIds).del(),
    () => knex('form_tenant').whereIn('formId', formIds).del(),
    () => knex('form_role_user').whereIn('formId', formIds).del(),
    () => knex('form_identity_provider').whereIn('formId', formIds).del(),
    () => knex('form_version').whereIn('formId', formIds).del(),
    () => knex('form').whereIn('id', formIds).del(),
    () => knex('user_login_history').whereIn('userId', userIds).del(),
    () => knex('user').whereIn('id', userIds).del(),
  ];

  const errors = [];
  for (const step of steps) {
    try {
      await step();
    } catch (error) {
      errors.push(error);
    }
  }

  if (errors.length) {
    throw new AggregateError(errors, `Failed to remove ${prefix} rows`);
  }
};

module.exports = { connect, newTag, insertForm, insertSubmission, insertUser, removeRows };
