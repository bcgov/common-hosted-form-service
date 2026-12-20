const Problem = require('api-problem');
const uuid = require('uuid');
const { User, UserFormPreferences, Label, UserLoginHistory } = require('../common/models');
const { IdirCodes } = require('../common/constants');
const idpService = require('../../components/idpService');

// User search terms. IDIR users can search by any term and by part of a value.
// Other users search by whole email or username. An identity provider can have
// its own rules for who searches it.
const COMMON_TERMS = ['email', 'username'];
const IDIR_TERMS = new Set(['search', 'fullName', 'firstName', 'lastName', 'idpUserId']);
const SEARCH_TERMS = [...COMMON_TERMS, ...IDIR_TERMS];
const SEARCH_PARAMS = ['idpCode', 'stale', ...SEARCH_TERMS];
const MIN_TERM_LENGTH = 3;

const _searchParams = (params) => {
  const result = {};
  for (const key of SEARCH_PARAMS) {
    const value = params?.[key];
    if (value === undefined || value === '') continue;
    if (typeof value !== 'string') {
      throw new Problem(422, { detail: `${key} must be a single value.` });
    }
    result[key] = value;
  }
  if (result.stale && !['true', 'false'].includes(result.stale)) {
    throw new Problem(422, { detail: 'stale must be true or false.' });
  }
  return result;
};

const service = {
  //
  // User
  //
  list: async (params, currentUser) => {
    const query = _searchParams(params);
    if (!query.idpCode || !(await idpService.findByCode(query.idpCode))) {
      throw new Problem(422, { detail: 'A known idpCode is required.' });
    }

    const terms = SEARCH_TERMS.filter((key) => query[key]);
    if (!terms.length || terms.some((key) => query[key].length < MIN_TERM_LENGTH)) {
      throw new Problem(422, { detail: `A search term of at least ${MIN_TERM_LENGTH} characters is required.` });
    }

    const exactOnly = !IdirCodes.includes(currentUser?.idp);
    if (exactOnly && terms.some((key) => IDIR_TERMS.has(key))) {
      throw new Problem(422, { detail: 'Search by an exact email or username.' });
    }

    return idpService.userSearch(query, { exactOnly });
  },

  read: (userId) => {
    return User.query().findById(userId).throwIfNotFound();
  },

  readSafe: (userId) => {
    return User.query().modify('safeSelect').findById(userId).throwIfNotFound();
  },

  readByKeycloakId: (keycloakId) => {
    if (!keycloakId) return null;
    return User.query().modify('filterKeycloakId', keycloakId).first();
  },

  update: async (userId, data, currentUser) => {
    if (!data || typeof data.stale !== 'boolean' || Object.keys(data).length !== 1) {
      throw new Problem(422, {
        detail: 'Only the stale user status can be updated.',
      });
    }

    await User.query()
      .patchAndFetchById(userId, { stale: data.stale, updatedBy: currentUser?.usernameIdp || 'ADMIN' })
      .throwIfNotFound();

    return service.readSafe(userId);
  },

  markStaleUsers: () => {
    const cutoff = new Date();
    cutoff.setUTCFullYear(cutoff.getUTCFullYear() - 1);

    const hasIdirLogin = UserLoginHistory.query().select(1).whereColumn('user_login_history.userId', 'users.id').whereIn('user_login_history.idpCode', IdirCodes);

    const hasRecentIdirLogin = hasIdirLogin.clone().where('user_login_history.lastLoginAt', '>=', cutoff.toISOString());

    return User.query()
      .alias('users')
      .patch({ stale: true, updatedBy: 'stale-user-cronjob' })
      .whereIn('users.idpCode', IdirCodes)
      .where('users.stale', false)
      .whereExists(hasIdirLogin)
      .whereNotExists(hasRecentIdirLogin);
  },

  //
  // User Labels
  //
  readUserLabels: (currentUser) => {
    return Label.query().where('userId', currentUser.id).select('labelText');
  },

  updateUserLabels: async (currentUser, body) => {
    let trx;
    try {
      if (!body || !Array.isArray(body)) {
        throw new Problem(422, {
          detail: 'Could not update user labels. Invalid options provided',
        });
      }
      trx = await Label.startTransaction();
      for (const labelText of body) {
        const existingLabel = await Label.query()
          .where({
            userId: currentUser.id,
            labelText: labelText,
          })
          .first();

        if (!existingLabel) {
          await Label.query(trx).insert({
            id: uuid.v4(),
            userId: currentUser.id,
            labelText: labelText,
          });
        }
      }
      await trx.commit();
      return service.readUserLabels(currentUser);
    } catch (err) {
      if (trx) await trx.rollback();
      throw err;
    }
  },

  //
  // User Preferences
  //
  deleteUserPreferences: (currentUser) => {
    return UserFormPreferences.query().delete().where('userId', currentUser.id).throwIfNotFound();
  },

  readUserPreferences: (currentUser) => {
    return UserFormPreferences.query().where('userId', currentUser.id);
  },

  updateUserPreferences: async (currentUser, body) => {
    let trx;
    try {
      if (!body || !body.forms || !Array.isArray(body.forms)) {
        throw new Problem(422, {
          detail: 'Could not update user preferences. Invalid options provided',
        });
      }

      trx = await UserFormPreferences.startTransaction();

      body.forms.forEach(async (form) => {
        const current = await service.readUserFormPreferences(currentUser, form.formId);

        if (current) {
          await UserFormPreferences.query(trx).patchAndFetchById([currentUser.id, form.formId], {
            preferences: form.preferences,
            updatedBy: currentUser.usernameIdp,
          });
        } else {
          await UserFormPreferences.query(trx).insert({
            userId: currentUser.id,
            formId: form.formId,
            preferences: form.preferences,
            createdBy: currentUser.usernameIdp,
          });
        }
      });

      await trx.commit();
      return service.readUserPreferences(currentUser);
    } catch (err) {
      if (trx) await trx.rollback();
      throw err;
    }
  },

  //
  // User Form Preferences
  //
  deleteUserFormPreferences: (currentUser, formId) => {
    return UserFormPreferences.query().deleteById([currentUser.id, formId]).throwIfNotFound();
  },

  readUserFormPreferences: (currentUser, formId) => {
    return UserFormPreferences.query().findById([currentUser.id, formId]).first();
  },

  updateUserFormPreferences: async (currentUser, formId, preferences) => {
    let trx;
    try {
      let result;

      const current = await service.readUserFormPreferences(currentUser, formId);
      trx = await UserFormPreferences.startTransaction();

      if (current) {
        result = await UserFormPreferences.query(trx).patchAndFetchById([currentUser.id, formId], {
          preferences: preferences,
          updatedBy: currentUser.usernameIdp,
        });
      } else {
        result = await UserFormPreferences.query(trx).insertAndFetch({
          userId: currentUser.id,
          formId: formId,
          preferences: preferences,
          createdBy: currentUser.usernameIdp,
        });
      }

      await trx.commit();
      return result;
    } catch (err) {
      if (trx) await trx.rollback();
      throw err;
    }
  },
};

module.exports = service;
