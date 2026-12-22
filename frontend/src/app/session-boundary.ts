import type { AuthSession } from '../lib/auth-client';

export interface SessionBoundary {
  /** React key of the state that belongs to one session. */
  key: number;
  resolved: boolean;
  scope: string;
}

export function sessionScope(session: AuthSession | null): string {
  // Remount local dialogs/forms at the session boundary: query eviction alone does
  // not discard a selected private incident or an unfinished report from React state.
  return JSON.stringify([
    session?.session.id ?? null,
    session?.user.id ?? null,
    session?.user.uprawnienia ?? null,
    session?.user.serviceKey ?? null,
  ]);
}

/**
 * The first answer about the session only tells who has been using the page since it loaded,
 * so it keeps their state. Every later change of the session starts a new boundary.
 */
export function nextSessionBoundary(
  previous: SessionBoundary | null,
  session: AuthSession | null,
  isPending: boolean,
): SessionBoundary {
  const scope = sessionScope(session);
  const resolved = previous?.resolved === true || session !== null || !isPending;
  if (previous === null) return { key: 0, resolved, scope };
  if (previous.scope === scope && previous.resolved === resolved) return previous;
  const startsNewBoundary = previous.resolved && previous.scope !== scope;
  return { key: previous.key + (startsNewBoundary ? 1 : 0), resolved, scope };
}
