import { describe, expect, it } from 'vitest';

import { userSearchQuery } from '~/utils/userSearch';

describe('userSearchQuery', () => {
  const rules = {
    text: { minLength: 4, message: 'text message' },
    email: { exact: true, message: 'email message' },
  };
  const tooShort = (length) => ({
    hint: {
      key: 'trans.manageSubmissionUsers.searchMinLength',
      values: { length },
    },
  });

  it.each([
    ['ab', tooShort(3)],
    ['abc', { params: { search: 'abc' } }],
    ['a@b', { params: { search: 'a@b' } }],
  ])('turns %s into a search without rules', (input, expected) => {
    expect(userSearchQuery(input, null)).toEqual(expected);
  });

  it.each([
    ['abc', tooShort(4)],
    ['a@b', tooShort(4)],
    ['abcd', { params: { username: 'abcd' } }],
    ['a@example', { hint: { key: 'email message', values: {} } }],
    ['a@example.com', { params: { email: 'a@example.com' } }],
  ])('follows the rules of the identity provider for %s', (input, expected) => {
    expect(userSearchQuery(input, rules)).toEqual(expected);
  });
});
