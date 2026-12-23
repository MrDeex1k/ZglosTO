import {
  createWhiteLabelConfigReadiness,
  loadProcessWhiteLabelConfig,
} from '@zglosto/white-label-config';
import { shutdownObservability } from '@zglosto/observability/register';
import { LocalRateLimiter } from '@zglosto/rate-limiting';

import { createAuthorizationApp } from './src/app.ts';
import { closeAuthDatabase } from './src/auth.ts';
import {
  closeAuthorizationTransientStore,
  initializeAuthorizationTransientStore,
} from './src/distributed-rate-limit.ts';
import { env } from './src/env.ts';
import { logApiRequest } from './src/logger.ts';
import { closeMtlsServer, startMtlsAuthorizationServer } from './src/mtls-server.ts';

const loadedWhiteLabelConfig = loadProcessWhiteLabelConfig();
const configReadiness = createWhiteLabelConfigReadiness(loadedWhiteLabelConfig);
const localRateLimiter = new LocalRateLimiter(env.localRateLimit);
await initializeAuthorizationTransientStore();
const app = createAuthorizationApp({ configReadiness, localRateLimiter });

const server = startMtlsAuthorizationServer(app.fetch, env.mtls);
void logApiRequest(
  'SERVER',
  'START',
  200,
  true,
  `Serwer autoryzacji mTLS uruchamiany na porcie ${env.mtls.port}`,
).catch(() => {
  // Brak możliwości zapisu logu nie może zatrzymać serwera.
});

// Unref'd backstop below the 30 s container grace period, in case resource cleanup hangs.
const SHUTDOWN_DEADLINE_MS = 20_000;
let stopping = false;
async function shutdown(): Promise<void> {
  if (stopping) return;
  stopping = true;
  setTimeout(() => process.exit(1), SHUTDOWN_DEADLINE_MS).unref();
  await closeMtlsServer(server);
  localRateLimiter.close();
  closeAuthorizationTransientStore();
  const results = await Promise.allSettled([closeAuthDatabase(), shutdownObservability()]);
  process.exit(results.some(({ status }) => status === 'rejected') ? 1 : 0);
}

process.once('SIGINT', () => void shutdown());
process.once('SIGTERM', () => void shutdown());
