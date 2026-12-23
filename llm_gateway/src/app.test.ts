import { expect, test, vi } from 'vitest';
import {
  LLM_CLASSIFICATION_CONTENT_TYPE,
  LLM_CLASSIFICATION_HTTP_METHOD,
  LLM_CLASSIFICATION_LEGACY_HTTP_METHOD,
  LLM_CLASSIFICATION_PATH,
} from '@zglosto/contracts';
import { createWorkloadAuthHeaders, WorkloadReplayCache } from '@zglosto/workload-auth';
import { createApp } from './app.ts';
import { DisabledRuntime, type ModelRuntime } from './runtime.ts';

const hmacKey = Buffer.alloc(32, 3);

function protection() {
  return {
    authClockSkewSeconds: 30,
    hmacKey,
    hmacKeyId: 'backend-v1',
    maxBodyBytes: 32_768,
    maxConcurrentClassifications: 4,
    replayCache: new WorkloadReplayCache(100),
  };
}

function authenticatedRequest(
  body: string,
  method:
    | typeof LLM_CLASSIFICATION_HTTP_METHOD
    | typeof LLM_CLASSIFICATION_LEGACY_HTTP_METHOD = LLM_CLASSIFICATION_HTTP_METHOD,
): RequestInit {
  const bytes = Buffer.from(body);
  return {
    method,
    headers: {
      'content-type': LLM_CLASSIFICATION_CONTENT_TYPE,
      ...createWorkloadAuthHeaders(
        {
          body: bytes,
          keyId: 'backend-v1',
          method,
          path: LLM_CLASSIFICATION_PATH,
        },
        hmacKey,
      ),
    },
    body,
  };
}

test('returns a stable fallback while the runtime is disabled', async () => {
  const body = JSON.stringify({
    description: 'Dziura w drodze',
    address: null,
    city: 'Warszawa',
  });
  const response = await createApp(new DisabledRuntime(), protection()).request(
    LLM_CLASSIFICATION_PATH,
    authenticatedRequest(body),
  );

  expect(response.status).toBe(200);
  expect(response.headers.get('accept-query')).toBe(LLM_CLASSIFICATION_CONTENT_TYPE);
  expect(response.headers.get('cache-control')).toBe('no-store');
  expect(await response.json()).toEqual({
    classification: 'unknown',
    serviceKey: null,
    confidence: null,
    reason: 'disabled',
    modelAvailable: false,
    source: 'fallback',
  });
});

test('rejects unauthenticated and replayed classification requests', async () => {
  const app = createApp(new DisabledRuntime(), protection());
  const body = JSON.stringify({ description: 'test', address: null, city: null });
  const unauthenticated = await app.request(LLM_CLASSIFICATION_PATH, {
    method: LLM_CLASSIFICATION_HTTP_METHOD,
    headers: { 'content-type': LLM_CLASSIFICATION_CONTENT_TYPE },
    body,
  });
  expect(unauthenticated.status).toBe(401);

  const signed = authenticatedRequest(body);
  expect((await app.request(LLM_CLASSIFICATION_PATH, signed)).status).toBe(200);
  expect((await app.request(LLM_CLASSIFICATION_PATH, signed)).status).toBe(401);
});

test('temporarily accepts the legacy POST classification contract', async () => {
  const body = JSON.stringify({ description: 'test', address: null, city: null });
  const response = await createApp(new DisabledRuntime(), protection()).request(
    LLM_CLASSIFICATION_PATH,
    authenticatedRequest(body, LLM_CLASSIFICATION_LEGACY_HTTP_METHOD),
  );

  expect(response.status).toBe(200);
  expect(response.headers.get('accept-query')).toBe(LLM_CLASSIFICATION_CONTENT_TYPE);
});

test('requires application/json for classification query content', async () => {
  const app = createApp(new DisabledRuntime(), protection());
  const body = JSON.stringify({ description: 'test', address: null, city: null });
  const missingContentType = authenticatedRequest(body);
  const missingHeaders = new Headers(missingContentType.headers);
  missingHeaders.delete('content-type');
  missingContentType.headers = missingHeaders;

  const missing = await app.request(LLM_CLASSIFICATION_PATH, missingContentType);
  expect(missing.status).toBe(415);
  expect(missing.headers.get('accept-query')).toBe(LLM_CLASSIFICATION_CONTENT_TYPE);

  const inconsistentContentType = authenticatedRequest(body);
  const inconsistentHeaders = new Headers(inconsistentContentType.headers);
  inconsistentHeaders.set('content-type', 'text/plain');
  inconsistentContentType.headers = inconsistentHeaders;
  expect((await app.request(LLM_CLASSIFICATION_PATH, inconsistentContentType)).status).toBe(415);
});

test('rejects oversized bodies before classification', async () => {
  const limited = protection();
  limited.maxBodyBytes = 8;
  const response = await createApp(new DisabledRuntime(), limited).request(
    LLM_CLASSIFICATION_PATH,
    authenticatedRequest('{"description":"too large"}'),
  );
  expect(response.status).toBe(413);
});

test('limits concurrent classifications per replica', async () => {
  let release = (): void => {
    throw new Error('Classification was not started');
  };
  let started = (): void => {
    throw new Error('Start observer was not initialized');
  };
  const startedPromise = new Promise<void>((resolve) => {
    started = resolve;
  });
  const runtime: ModelRuntime = {
    name: 'concurrency-test',
    classify: async () => {
      started();
      await new Promise<void>((resolve) => {
        release = resolve;
      });
      return {
        classification: 'unknown',
        serviceKey: null,
        confidence: null,
        reason: 'disabled',
        modelAvailable: false,
        source: 'fallback',
      };
    },
    health: async () => ({
      status: 'ok',
      service: 'llm_gateway',
      model: 'disabled',
      enabled: false,
      loaded: false,
      error: 'model_disabled',
    }),
  };
  const consumeNonce = vi.fn(async () => true);
  const app = createApp(runtime, {
    ...protection(),
    consumeNonce,
    maxConcurrentClassifications: 1,
  });
  const body = JSON.stringify({ description: 'test', address: null, city: null });
  const first = app.request(LLM_CLASSIFICATION_PATH, authenticatedRequest(body));
  await startedPromise;
  const second = await app.request(LLM_CLASSIFICATION_PATH, authenticatedRequest(body));
  expect(second.status).toBe(429);
  expect(consumeNonce).toHaveBeenCalledOnce();
  release();
  expect((await first).status).toBe(200);
});

test('counts requests waiting for the shared nonce store and releases rejected slots', async () => {
  let settleNonce = (_accepted: boolean): void => {};
  const consumeNonce = vi
    .fn<(identifier: string) => Promise<boolean>>()
    .mockResolvedValue(true)
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          settleNonce = resolve;
        }),
    );
  const app = createApp(new DisabledRuntime(), {
    ...protection(),
    consumeNonce,
    maxConcurrentClassifications: 1,
  });
  const body = JSON.stringify({ description: 'test', address: null, city: null });
  const send = () => app.request(LLM_CLASSIFICATION_PATH, authenticatedRequest(body));
  const first = send();
  await vi.waitFor(() => expect(consumeNonce).toHaveBeenCalledOnce());
  expect((await send()).status).toBe(429);
  settleNonce(false);
  expect((await first).status).toBe(401);
  expect((await send()).status).toBe(200);
});

test('does not expose incident content in gateway logs', async () => {
  const events: string[] = [];
  const original = console.info;
  console.info = (message: unknown): void => {
    events.push(String(message));
  };
  const runtime: ModelRuntime = {
    name: 'test',
    classify: async () => ({
      classification: 'municipal',
      serviceKey: null,
      confidence: 0.9,
      reason: null,
      modelAvailable: true,
      source: 'model',
    }),
    health: async () => ({
      status: 'ok',
      service: 'llm_gateway',
      model: 'test',
      enabled: true,
      loaded: true,
      error: null,
    }),
  };
  try {
    const body = JSON.stringify({ description: 'sekretna treść', address: null, city: null });
    await createApp(runtime, protection()).request(
      LLM_CLASSIFICATION_PATH,
      authenticatedRequest(body),
    );
  } finally {
    console.info = original;
  }
  expect(events.join('\n')).not.toContain('sekretna treść');
});

test('rejects classification when shared replay protection fails', async () => {
  const body = JSON.stringify({ description: 'Dziura w drodze', address: null, city: 'Warszawa' });
  const app = createApp(new DisabledRuntime(), {
    ...protection(),
    consumeNonce: async () => {
      throw new Error('Redis unavailable');
    },
  });
  const response = await app.request(LLM_CLASSIFICATION_PATH, authenticatedRequest(body));
  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({ error: 'replay_protection_unavailable' });
});

test('rejects the same signed request on another replica using shared nonce protection', async () => {
  const seen = new Set<string>();
  const consumeNonce = async (id: string) => {
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  };
  const first = createApp(new DisabledRuntime(), { ...protection(), consumeNonce });
  const second = createApp(new DisabledRuntime(), { ...protection(), consumeNonce });
  const body = JSON.stringify({ description: 'Dziura w drodze', address: null, city: 'Warszawa' });
  const request = authenticatedRequest(body);
  expect((await first.request(LLM_CLASSIFICATION_PATH, request)).status).toBe(200);
  expect((await second.request(LLM_CLASSIFICATION_PATH, request)).status).toBe(401);
});
