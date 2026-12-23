import { describe, expect, test } from 'vitest';

import { loginErrorKey, registerErrorKey } from './auth-error';

describe('loginErrorKey', () => {
  test.each([
    [{ status: 401, code: 'INVALID_EMAIL_OR_PASSWORD' }, 'invalidCredentials'],
    [{ status: 401 }, 'invalidCredentials'],
    [{ status: 400, code: 'INVALID_EMAIL' }, 'invalidEmail'],
    [{ status: 429 }, 'rateLimited'],
    [{ status: 403, code: 'INVALID_ORIGIN', message: 'Invalid origin' }, 'genericError'],
    [{ status: 503, message: 'Session permissions are temporarily unavailable.' }, 'genericError'],
    [undefined, 'genericError'],
  ])('maps %j to %s', (error, expected) => {
    expect(loginErrorKey(error)).toBe(expected);
  });
});

describe('registerErrorKey', () => {
  test.each([
    [{ status: 422, code: 'USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL' }, 'userExists'],
    [{ status: 422, code: 'USER_ALREADY_EXISTS' }, 'userExists'],
    [{ status: 400, code: 'INVALID_EMAIL' }, 'invalidEmail'],
    [{ status: 400, code: 'PASSWORD_TOO_SHORT' }, 'weakPassword'],
    [{ status: 429 }, 'rateLimited'],
    [{ status: 403, code: 'INVALID_ORIGIN', message: 'Invalid origin' }, 'genericError'],
    [undefined, 'genericError'],
  ])('maps %j to %s', (error, expected) => {
    expect(registerErrorKey(error)).toBe(expected);
  });
});
