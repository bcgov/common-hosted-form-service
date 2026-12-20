const Problem = require('api-problem');

const cssService = require('../../components/cssService');
const { IdirCodes } = require('../common/constants');

const SEARCH_TERMS = ['email', 'firstName', 'lastName', 'guid'];
const MIN_TERM_LENGTH = 2;

const _searchParams = (params) => {
  const result = {};
  for (const key of SEARCH_TERMS) {
    const value = params?.[key];
    if (value === undefined || value === '') continue;
    if (typeof value !== 'string' || value.trim().length < MIN_TERM_LENGTH) {
      throw new Problem(422, { detail: `${key} must be a single value of at least ${MIN_TERM_LENGTH} characters.` });
    }
    result[key] = value.trim();
  }
  if (!Object.keys(result).length) {
    throw new Problem(422, { detail: `A search term is required: ${SEARCH_TERMS.join(', ')}.` });
  }
  return result;
};

const service = {
  /**
   * Searches IDIR users by email, firstName, lastName or guid.
   *
   * @param {object} params the search terms.
   * @param {object} currentUser the user that is searching.
   * @returns the search response.
   */
  queryIdirUsers: async (params, currentUser) => {
    if (!IdirCodes.includes(currentUser?.idp)) {
      throw new Problem(403, { detail: 'An IDIR login is required.' });
    }

    const terms = _searchParams(params);
    try {
      return await cssService.queryIdirUsers(terms);
    } catch {
      // cssService logs the cause. Its status is about the CSS API, not this request.
      throw new Problem(502, { detail: 'The IDIR user search is unavailable.' });
    }
  },
};

module.exports = service;
