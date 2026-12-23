import { expect, test, vi } from 'vitest';

vi.mock('../lib/auth-client', () => ({ useSession: vi.fn(), signOut: vi.fn() }));
vi.mock('../hooks/use-incident-data', () => ({ useIncidentData: vi.fn() }));
vi.mock('../hooks/use-incident-mutations', () => ({ useServiceIncidentMutation: vi.fn() }));
vi.mock('../queries/incidents', () => ({
  incidentQueryKeys: { private: ['incidents', 'private'] },
}));
import type { AuthSession } from '../lib/auth-client';
import { SessionAppRouteStateProvider } from './app-route-state';
import { nextSessionBoundary, type SessionBoundary } from './session-boundary';

const session = {
  session: { id: 'session-a' },
  user: { id: 'resident-a', uprawnienia: 'mieszkaniec', serviceKey: null as string | null },
};
function boundaryKey(data: unknown) {
  // SAFETY: the boundary reads only the identifiers present in these fixtures.
  return SessionAppRouteStateProvider({ children: null, session: data as AuthSession | null }).key;
}

/** Boundary keys after each successive answer of `useSession`. */
function boundaryKeys(...answers: (readonly [data: unknown, isPending: boolean])[]): number[] {
  let boundary: SessionBoundary | null = null;
  return answers.map(([data, isPending]) => {
    // SAFETY: the boundary reads only the identifiers present in these fixtures.
    boundary = nextSessionBoundary(boundary, data as AuthSession | null, isPending);
    return boundary.key;
  });
}

test('private dialog/form state gets a new React boundary on logout and account/session changes', () => {
  const initial = boundaryKey(session);
  expect(boundaryKey(structuredClone(session))).toBe(initial);
  expect(boundaryKey(null)).not.toBe(initial);
  expect(boundaryKey({ ...session, user: { ...session.user, id: 'resident-b' } })).not.toBe(
    initial,
  );
  expect(boundaryKey({ ...session, session: { id: 'session-b' } })).not.toBe(initial);
});

test('role and service reassignment also discard selected private incident state', () => {
  const serviceSession = {
    ...session,
    user: { ...session.user, uprawnienia: 'sluzby', serviceKey: 'a' },
  };
  expect(boundaryKey(serviceSession)).not.toBe(boundaryKey(session));
  expect(
    boundaryKey({ ...serviceSession, user: { ...serviceSession.user, serviceKey: 'b' } }),
  ).not.toBe(boundaryKey(serviceSession));
});

test('the first answer about the session keeps a report started while it was loading', () => {
  expect(boundaryKeys([null, true], [session, false])).toEqual([0, 0]);
  expect(boundaryKeys([null, true], [null, false])).toEqual([0, 0]);
});

test('every session change after the first answer starts a new boundary', () => {
  const other = { ...session, session: { id: 'session-b' } };
  const reassigned = { ...session, user: { ...session.user, uprawnienia: 'sluzby' } };
  // Better Auth reports a pending session again while it refetches after sign-in.
  expect(boundaryKeys([null, true], [null, false], [null, true], [session, false])).toEqual([
    0, 0, 0, 1,
  ]);
  // Sign-out right after the first answer returns to the initial scope, but not to its state.
  expect(boundaryKeys([null, true], [session, false], [null, false])).toEqual([0, 0, 1]);
  expect(boundaryKeys([session, false], [structuredClone(session), true])).toEqual([0, 0]);
  expect(boundaryKeys([session, false], [other, false], [reassigned, false])).toEqual([0, 1, 2]);
});
