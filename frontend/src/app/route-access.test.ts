import { expect, test } from 'vitest';

import { isProtectedPath } from './route-access';

test.each(['/', '/login', '/register', '/dashboards'])(
  'renders %s without waiting for the session',
  (path) => {
    expect(isProtectedPath(path)).toBe(false);
  },
);

test.each(['/dashboard', '/dashboard/admin', '/dashboard/mieszkaniec', '/dashboard/sluzby'])(
  'defers %s until the session is known',
  (path) => {
    expect(isProtectedPath(path)).toBe(true);
  },
);
