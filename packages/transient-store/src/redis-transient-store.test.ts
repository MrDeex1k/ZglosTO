import type { RedisClientType } from 'redis';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TransientStoreOperationError } from './port.js';
import { RedisTransientStore, type TransientStoreOperationEvent } from './redis-transient-store.js';

interface SetCommandOptions {
  condition?: 'NX';
  expiration: { type: 'PX'; value: number };
}

interface EvalCommandOptions {
  arguments: string[];
  keys: string[];
}

class FakeRedisClient {
  isOpen = false;
  isReady = false;
  destroyed = false;
  readonly del = vi.fn(async (_key: string) => 1);
  readonly eval = vi.fn<(script: string, options: EvalCommandOptions) => Promise<unknown>>(
    async (script: string, _options: EvalCommandOptions) =>
      script.includes("'INCR'") ? [3, 4_500] : 1,
  );
  readonly get = vi.fn<(_key: string) => Promise<string | null>>(async (_key: string) => 'cached');
  readonly ping = vi.fn(async () => 'PONG');
  readonly set = vi.fn(async (_key: string, _value: string, _options: SetCommandOptions) => 'OK');

  async connect(): Promise<this> {
    this.isOpen = true;
    this.isReady = true;
    return this;
  }

  withAbortSignal(_signal: AbortSignal): this {
    return this;
  }

  destroy(): void {
    this.destroyed = true;
    this.isOpen = false;
    this.isReady = false;
  }
}

function pendingConnection() {
  let resolve!: (client: FakeRedisClient) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<FakeRedisClient>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

const stores: RedisTransientStore[] = [];

afterEach(() => {
  for (const store of stores.splice(0)) store.close();
});

function createStore(
  client = new FakeRedisClient(),
  commandTimeoutMs = 500,
  onOperation?: (event: TransientStoreOperationEvent) => void,
  createClient = () => client,
): {
  client: FakeRedisClient;
  store: RedisTransientStore;
} {
  const store = new RedisTransientStore(() => createClient() as unknown as RedisClientType, {
    commandTimeoutMs,
    connectTimeoutMs: 1_000,
    keyPrefix: 'zglosto',
    ...(onOperation === undefined ? {} : { onOperation }),
  });
  stores.push(store);
  return { client, store };
}

describe('RedisTransientStore', () => {
  it('qualifies keys and performs cache operations with millisecond TTL', async () => {
    const { client, store } = createStore();

    await store.connect();
    await store.ping();
    await expect(store.get('cache:homepage')).resolves.toBe('cached');
    await store.set('cache:homepage', '[]', 900_000);
    await expect(store.delete('cache:homepage')).resolves.toBe(true);

    expect(client.isOpen).toBe(true);
    expect(client.get).toHaveBeenCalledWith('zglosto:cache:homepage');
    expect(client.set).toHaveBeenCalledWith('zglosto:cache:homepage', '[]', {
      expiration: { type: 'PX', value: 900_000 },
    });
    expect(client.del).toHaveBeenCalledWith('zglosto:cache:homepage');
  });

  it('uses one Lua operation for atomic increment and TTL repair', async () => {
    const { client, store } = createStore();

    await expect(store.increment('rate-limit:incident:hash', 60_000)).resolves.toEqual({
      resetAfterMs: 4_500,
      value: 3,
    });

    const [script, options] = client.eval.mock.calls[0] ?? [];
    expect(script).toContain("redis.call('INCR', KEYS[1])");
    expect(script).toContain("redis.call('PEXPIRE', KEYS[1], ARGV[1])");
    expect(options).toEqual({
      arguments: ['60000'],
      keys: ['zglosto:rate-limit:incident:hash'],
    });
  });

  it('reconnects a stale open client so readiness can recover after an outage', async () => {
    const { client, store } = createStore();
    await store.connect();
    client.isReady = false;

    await store.connect();

    expect(client.destroyed).toBe(true);
    expect(client.isOpen).toBe(true);
    expect(client.isReady).toBe(true);
  });

  it('shares a pending connection and clears a rejected attempt for retry', async () => {
    const client = new FakeRedisClient();
    const pending = pendingConnection();
    const connect = vi.spyOn(client, 'connect').mockImplementationOnce(() => {
      client.isOpen = true;
      return pending.promise;
    });
    const destroy = vi.spyOn(client, 'destroy');
    const { store } = createStore(client);

    const first = store.connect();
    const second = store.connect();
    expect(second).toBe(first);
    expect(connect).toHaveBeenCalledOnce();
    expect(destroy).not.toHaveBeenCalled();

    pending.reject(new Error('Connection unavailable'));
    await expect(first).rejects.toThrow('Transient store operation failed: connect');
    await expect(second).rejects.toThrow('Transient store operation failed: connect');
    await expect(store.connect()).resolves.toBeUndefined();
    expect(connect).toHaveBeenCalledTimes(2);
    expect(client.isReady).toBe(true);
  });

  it.each(['resolves', 'rejects'] as const)(
    'disposes the timed-out client if its connection later %s',
    async (outcome) => {
      vi.useFakeTimers();
      try {
        const client = new FakeRedisClient();
        const pending = pendingConnection();
        const connect = vi.spyOn(client, 'connect').mockImplementationOnce(() => {
          client.isOpen = true;
          return pending.promise;
        });
        const destroy = vi.spyOn(client, 'destroy');
        const replacement = new FakeRedisClient();
        const factory = vi.fn(() => replacement).mockReturnValueOnce(client);
        const { store } = createStore(client, 500, undefined, factory);

        const first = store.connect();
        const second = store.connect();
        const firstError = expect(first).rejects.toThrow(
          'Transient store operation failed: connect',
        );
        const secondError = expect(second).rejects.toThrow(
          'Transient store operation failed: connect',
        );
        await vi.advanceTimersByTimeAsync(1_000);
        await Promise.all([firstError, secondError]);
        expect(destroy).toHaveBeenCalledOnce();
        expect(client.isOpen).toBe(false);
        await expect(store.connect()).resolves.toBeUndefined();
        expect(factory).toHaveBeenCalledTimes(2);
        expect(connect).toHaveBeenCalledOnce();

        if (outcome === 'resolves') {
          // The provider can assign a socket after clearing its open flag on cancellation.
          client.isReady = true;
          pending.resolve(client);
        } else {
          pending.reject(new Error('Canceled socket closed'));
        }
        await Promise.resolve();
        expect(destroy).toHaveBeenCalledTimes(2);
        expect(client.isReady).toBe(false);
        expect(replacement.isReady).toBe(true);
        await store.ping();
        expect(replacement.ping).toHaveBeenCalledOnce();
      } finally {
        vi.useRealTimers();
      }
    },
  );

  it('acquires a lease with SET NX PX and releases only the matching token', async () => {
    const { client, store } = createStore();

    await expect(store.acquireLease('lock:homepage', 'lease-token', 5_000)).resolves.toBe(true);
    await expect(store.releaseLease('lock:homepage', 'lease-token')).resolves.toBe(true);

    expect(client.set).toHaveBeenCalledWith('zglosto:lock:homepage', 'lease-token', {
      condition: 'NX',
      expiration: { type: 'PX', value: 5_000 },
    });
    const [script, options] = client.eval.mock.calls[0] ?? [];
    expect(script).toContain("redis.call('GET', KEYS[1]) == ARGV[1]");
    expect(options).toEqual({
      arguments: ['lease-token'],
      keys: ['zglosto:lock:homepage'],
    });
  });

  it('atomically preserves an existing value and removes its legacy TTL', async () => {
    const { client, store } = createStore();
    client.eval.mockResolvedValueOnce('1000');

    await expect(store.getOrCreatePersistent('llm:replay:epoch', '2000')).resolves.toBe('1000');
    const [script, options] = client.eval.mock.calls[0] ?? [];
    expect(script).toContain("redis.call('PERSIST', KEYS[1])");
    expect(script).toContain("redis.call('SET', KEYS[1], ARGV[1])");
    expect(options).toEqual({ arguments: ['2000'], keys: ['zglosto:llm:replay:epoch'] });
  });

  it('wraps provider errors without including values or connection details', async () => {
    const client = new FakeRedisClient();
    client.get.mockRejectedValueOnce(new Error('redis://default:secret@redis:6379'));
    const { store } = createStore(client);

    const error = await store.get('cache:homepage').catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(TransientStoreOperationError);
    expect((error as TransientStoreOperationError).message).toBe(
      'Transient store operation failed: get',
    );
    expect((error as TransientStoreOperationError).message).not.toContain('secret');
  });

  it('bounds the complete operation even when an in-flight command does not settle', async () => {
    const client = new FakeRedisClient();
    client.get.mockImplementationOnce(() => new Promise<string | null>(() => {}));
    const { store } = createStore(client, 10);

    await expect(store.get('cache:homepage')).rejects.toThrow(
      'Transient store operation failed: get',
    );
  });

  it('handles a command that rejects after its timeout', async () => {
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);
    try {
      const client = new FakeRedisClient();
      let rejectCommand: (error: Error) => void = () => {};
      client.get.mockImplementationOnce(
        () =>
          new Promise<string | null>((_resolve, reject) => {
            rejectCommand = reject;
          }),
      );
      const { store } = createStore(client, 10);
      await expect(store.get('cache:homepage')).rejects.toThrow(
        'Transient store operation failed: get',
      );

      rejectCommand(new Error('late provider failure'));
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(unhandled).not.toHaveBeenCalled();
    } finally {
      process.off('unhandledRejection', unhandled);
    }
  });

  it('reports successful and failed operations without exposing provider errors', async () => {
    const events: TransientStoreOperationEvent[] = [];
    const client = new FakeRedisClient();
    const { store } = createStore(client, 500, (event) => events.push(event));

    await store.ping();
    client.get.mockRejectedValueOnce(new Error('secret provider detail'));
    await expect(store.get('cache:homepage')).rejects.toThrow(
      'Transient store operation failed: get',
    );

    expect(events).toHaveLength(2);
    expect(events.map(({ operation, outcome }) => ({ operation, outcome }))).toEqual([
      { operation: 'ping', outcome: 'success' },
      { operation: 'get', outcome: 'error' },
    ]);
    expect(events.every(({ durationMs }) => durationMs >= 0)).toBe(true);
  });

  it('rejects unsafe keys, invalid TTLs and malformed Redis script replies', async () => {
    const { client, store } = createStore();

    await expect(store.get('contains spaces')).rejects.toThrow(
      'Transient store operation failed: get',
    );
    await expect(store.set('cache:key', 'value', 0)).rejects.toThrow(
      'ttlMs must be a positive integer',
    );
    client.eval.mockResolvedValueOnce(['invalid']);
    await expect(store.increment('rate-limit:key', 1_000)).rejects.toThrow(
      'Transient store operation failed: increment',
    );
  });

  it('destroys the client once and rejects operations after close', async () => {
    const { client, store } = createStore();
    await store.connect();

    store.close();
    store.close();

    expect(client.destroyed).toBe(true);
    await expect(store.get('cache:key')).rejects.toThrow('Transient store operation failed: get');
  });
});
