import { addCounter, recordHistogram } from '@zglosto/observability';
import { LocalRateLimiter, RateLimitKeyHasher } from '@zglosto/rate-limiting';
import type { TransientStore } from '@zglosto/transient-store';
import type { BetterAuthRateLimitOptions } from 'better-auth';

export type BetterAuthRateLimitStorage = NonNullable<BetterAuthRateLimitOptions['customStorage']>;

const FALLBACK_MAX_KEYS = 50_000;
const FALLBACK_CLEANUP_INTERVAL_MS = 60_000;

function retryAfterSeconds(resetAfterMs: number): number {
  return Math.max(1, Math.ceil(resetAfterMs / 1_000));
}

function recordDecision(outcome: 'allowed' | 'fallback' | 'rejected', durationMs: number): void {
  const attributes = {
    outcome,
    scope: 'better-auth',
    service: 'authorization',
    storage: 'redis',
  };
  addCounter('zglosto_rate_limit_distributed_requests', 1, attributes);
  recordHistogram('zglosto_rate_limit_distributed_duration_seconds', durationMs / 1_000, {
    outcome,
    scope: 'better-auth',
    service: 'authorization',
  });
}

export function createBetterAuthRateLimitStorage(
  store: TransientStore,
  keyHasher: RateLimitKeyHasher,
): BetterAuthRateLimitStorage {
  // One bounded limiter per distinct rule; the set of rules is fixed by configuration.
  const fallbackLimiters = new Map<string, LocalRateLimiter>();
  const fallbackLimiter = (rule: { max: number; window: number }): LocalRateLimiter => {
    const id = `${rule.max}/${rule.window}`;
    const existing = fallbackLimiters.get(id);
    if (existing) return existing;
    const limiter = new LocalRateLimiter({
      cleanupIntervalMs: FALLBACK_CLEANUP_INTERVAL_MS,
      maxKeys: FALLBACK_MAX_KEYS,
      maxRequests: rule.max,
      windowMs: rule.window * 1_000,
    });
    fallbackLimiters.set(id, limiter);
    return limiter;
  };

  return {
    consume: async (key, rule) => {
      const startedAt = performance.now();
      const hashedKey = keyHasher.hash('better-auth', key);
      try {
        const result = await store.increment(
          `rate-limit:better-auth:${hashedKey}`,
          rule.window * 1_000,
        );
        const allowed = result.value <= rule.max;
        recordDecision(allowed ? 'allowed' : 'rejected', performance.now() - startedAt);
        return {
          allowed,
          retryAfter: allowed ? null : retryAfterSeconds(result.resetAfterMs),
        };
      } catch {
        recordDecision('fallback', performance.now() - startedAt);
        // Keep the endpoint-specific limit in this replica's memory: the broad local flood
        // limit is too weak for login, and rejecting everyone contradicts degraded readiness.
        const decision = fallbackLimiter(rule).check(hashedKey);
        return {
          allowed: decision.allowed,
          retryAfter: decision.allowed ? null : decision.retryAfterSeconds,
        };
      }
    },
  };
}
