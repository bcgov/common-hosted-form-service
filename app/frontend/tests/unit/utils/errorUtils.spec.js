import { describe, expect, it } from 'vitest';

import { withRefusalReason } from '~/utils/errorUtils';

describe('withRefusalReason', () => {
  const error = (status, data) => ({ response: { status, data } });

  it.each([403, 409, 422, 429])('adds the reason of a %i', (status) => {
    expect(withRefusalReason('Not saved.', error(status, { detail: 'Reason.', title: 'Title' }))).toBe('Not saved. Reason.');
  });

  it('uses the title when there is no detail', () => {
    expect(withRefusalReason('Not saved.', error(422, { title: 'Title.' }))).toBe('Not saved. Title.');
  });

  it.each([
    ['a server error', error(500, { detail: 'Reason.' })],
    ['a failed login', error(401, { detail: 'Reason.' })],
    ['a refusal with no reason', error(422, undefined)],
    ['a refusal with the default title', error(422, { title: 'Unprocessable Entity' })],
    ['a reason that is not text', error(422, { detail: { a: 1 } })],
    ['a text body', error(429, 'Too many requests.')],
    ['no response', new Error('Network Error')],
    ['no error', undefined],
  ])('keeps the message for %s', (_name, value) => {
    expect(withRefusalReason('Not saved.', value)).toBe('Not saved.');
  });
});
