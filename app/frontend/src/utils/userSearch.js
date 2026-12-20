import { USER_SEARCH_MIN_LENGTH } from '~/store/identityProviders';
import { Regex } from '~/utils/constants';

/**
 * @function userSearchQuery
 * Turns the input of a user search into query parameters
 * @param {string} input The text to search for
 * @param {object} [rules] The search rules of the identity provider, if it has any
 * @returns {object} The params, or the hint to show when the input can't be searched
 */
export function userSearchQuery(input, rules) {
  const length = rules?.text.minLength ?? USER_SEARCH_MIN_LENGTH;
  if (input.length < length) {
    return {
      hint: {
        key: 'trans.manageSubmissionUsers.searchMinLength',
        values: { length },
      },
    };
  }
  if (!rules) return { params: { search: input } };
  if (!input.includes('@')) return { params: { username: input } };
  if (!new RegExp(Regex.EMAIL).test(input)) {
    return { hint: { key: rules.email.message, values: {} } };
  }
  return { params: { email: input } };
}
