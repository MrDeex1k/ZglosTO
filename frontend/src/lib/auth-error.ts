/** Fields of a Better Auth error response that decide which message the user sees. */
interface AuthError {
  code?: string | undefined;
  message?: string | undefined;
  status?: number | undefined;
}

type CommonErrorKey = 'genericError' | 'invalidEmail' | 'rateLimited';

function commonErrorKey(error: AuthError | null | undefined): CommonErrorKey {
  if (error?.status === 429) return 'rateLimited';
  if (error?.code === 'INVALID_EMAIL') return 'invalidEmail';
  return 'genericError';
}

/**
 * Server messages are English and technical (for example `Invalid origin`), so the forms
 * never show them and pick a key of the `auth` translations instead.
 */
export function loginErrorKey(
  error: AuthError | null | undefined,
): CommonErrorKey | 'invalidCredentials' {
  return error?.status === 401 ? 'invalidCredentials' : commonErrorKey(error);
}

export function registerErrorKey(
  error: AuthError | null | undefined,
): CommonErrorKey | 'userExists' | 'weakPassword' {
  if (error?.code?.startsWith('USER_ALREADY_EXISTS')) return 'userExists';
  if (error?.code === 'PASSWORD_TOO_SHORT') return 'weakPassword';
  return commonErrorKey(error);
}
