import { createTransientStoreRuntime } from '@zglosto/transient-store';
import { sharedNonceConsumer } from './replay-store.ts';
import { readFileSync } from 'node:fs';
import { shutdownObservability } from '@zglosto/observability/register';
import { decodeWorkloadKey, WorkloadReplayCache } from '@zglosto/workload-auth';
import { createApp } from './app.ts';
import { validateEnvironment } from './environment.ts';
import { closeMtlsServer, startMtlsGatewayServer } from './mtls-server.ts';
import { createRuntime } from './runtime.ts';

const environment = validateEnvironment();
const runtime = createRuntime(environment);
const hmacKey = decodeWorkloadKey(readFileSync(environment.hmacKeyFile, 'utf8'));
const redisMode = process.env.REDIS_MODE;
const transient = createTransientStoreRuntime(
  redisMode === 'local' || redisMode === 'external'
    ? {
        mode: redisMode,
        urlFile: process.env.REDIS_URL_FILE ?? '/run/secrets/redis/url',
        tlsCaPath: process.env.REDIS_TLS_CA_PATH || null,
        keyPrefix: 'zglosto:',
        commandTimeoutMs: 500,
        connectTimeoutMs: 1_000,
      }
    : {
        mode: 'disabled',
        urlFile: null,
        tlsCaPath: null,
        keyPrefix: 'zglosto:',
        commandTimeoutMs: 500,
        connectTimeoutMs: 1_000,
      },
);
try {
  await transient.store?.connect();
} catch (error) {
  // Readiness reports 503 and reconnects, so Redis can recover without a restart loop.
  console.error(
    JSON.stringify({
      error: { name: error instanceof Error ? error.name : 'unknown' },
      event: 'llm_gateway.redis.connection_failed',
      level: 'error',
      service: 'llm_gateway',
    }),
  );
}
const nonceConsumer = sharedNonceConsumer(transient.store, environment.authClockSkewSeconds);
// Establish the Redis generation during startup rather than on the first resident request.
if (environment.runtime !== 'disabled') void nonceConsumer.ready().catch(() => {});
const app = createApp(runtime, {
  ...(environment.runtime === 'disabled' ? {} : { replayReady: nonceConsumer.ready }),
  consumeNonce: environment.runtime === 'disabled' ? async () => true : nonceConsumer,
  authClockSkewSeconds: environment.authClockSkewSeconds,
  hmacKey,
  hmacKeyId: environment.hmacKeyId,
  maxBodyBytes: environment.maxBodyBytes,
  maxConcurrentClassifications: environment.maxConcurrentClassifications,
  replayCache: new WorkloadReplayCache(environment.authReplayMaxEntries),
});
const server = startMtlsGatewayServer(app.fetch, environment);

console.info(
  JSON.stringify({ event: 'llm_gateway.started', port: environment.port, runtime: runtime.name }),
);

// Unref'd backstop below the 30 s container grace period, in case resource cleanup hangs.
const SHUTDOWN_DEADLINE_MS = 20_000;
let stopping = false;
async function shutdown(): Promise<void> {
  if (stopping) return;
  stopping = true;
  setTimeout(() => process.exit(1), SHUTDOWN_DEADLINE_MS).unref();
  await closeMtlsServer(server);
  transient.store?.close();
  const [result] = await Promise.allSettled([shutdownObservability()]);
  process.exit(result.status === 'rejected' ? 1 : 0);
}

process.once('SIGINT', () => void shutdown());
process.once('SIGTERM', () => void shutdown());
