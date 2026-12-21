import { createHash } from 'node:crypto';
import type { RedisClientType } from 'redis';
import {
  TransientStoreOperationError,
  type TransientIncrementResult,
  type TransientStore,
} from './port.js';

function scriptSha1(script: string): string {
  return createHash('sha1').update(script).digest('hex');
}

const INCREMENT_WITH_TTL_SCRIPT = `
local value = redis.call('INCR', KEYS[1])
if value == 1 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
end
local ttl = redis.call('PTTL', KEYS[1])
if ttl < 0 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
  ttl = tonumber(ARGV[1])
end
return { value, ttl }
`;
const INCREMENT_WITH_TTL_SHA = scriptSha1(INCREMENT_WITH_TTL_SCRIPT);

const RELEASE_LEASE_SCRIPT = `
if redis.call('GET', KEYS[1]) == ARGV[1] then
  return redis.call('DEL', KEYS[1])
end
return 0
`;
const RELEASE_LEASE_SHA = scriptSha1(RELEASE_LEASE_SCRIPT);

const GET_OR_CREATE_PERSISTENT_SCRIPT = `
local value = redis.call('GET', KEYS[1])
if value then
  redis.call('PERSIST', KEYS[1])
  return value
end
redis.call('SET', KEYS[1], ARGV[1])
return ARGV[1]
`;
const GET_OR_CREATE_PERSISTENT_SHA = scriptSha1(GET_OR_CREATE_PERSISTENT_SCRIPT);

export interface RedisTransientStoreOptions {
  commandTimeoutMs: number;
  connectTimeoutMs: number;
  keyPrefix: string;
  onOperation?: (event: TransientStoreOperationEvent) => void;
}

export interface TransientStoreOperationEvent {
  durationMs: number;
  operation: TransientStoreOperationError['operation'];
  outcome: 'error' | 'success';
}

function positiveInteger(name: string, value: number): number {
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`${name} must be a positive integer`);
  }
  return value;
}

function validKey(value: string): string {
  if (!/^[A-Za-z0-9:_-]{1,512}$/.test(value)) {
    throw new Error('Transient store key contains unsupported characters or is too long');
  }
  return value;
}

function parsedInteger(value: unknown, field: string): number {
  const parsed =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && /^-?\d+$/.test(value)
        ? Number(value)
        : Number.NaN;
  if (!Number.isSafeInteger(parsed)) {
    throw new Error(`Redis returned an invalid ${field}`);
  }
  return parsed;
}

function incrementResult(value: unknown): TransientIncrementResult {
  if (!Array.isArray(value) || value.length !== 2) {
    throw new Error('Redis returned an invalid increment result');
  }
  const count = parsedInteger(value[0], 'counter value');
  const resetAfterMs = parsedInteger(value[1], 'counter TTL');
  if (count <= 0 || resetAfterMs <= 0) {
    throw new Error('Redis returned a non-positive counter value or TTL');
  }
  return { resetAfterMs, value: count };
}

export class RedisTransientStore implements TransientStore {
  readonly #createClient: () => RedisClientType;
  #activeClient: RedisClientType | undefined;
  readonly #commandTimeoutMs: number;
  readonly #connectTimeoutMs: number;
  readonly #keyPrefix: string;
  readonly #onOperation: ((event: TransientStoreOperationEvent) => void) | null;
  #connecting: Promise<void> | undefined;
  #closed = false;

  constructor(createClient: () => RedisClientType, options: RedisTransientStoreOptions) {
    this.#createClient = createClient;
    this.#activeClient = createClient();
    this.#commandTimeoutMs = positiveInteger('commandTimeoutMs', options.commandTimeoutMs);
    this.#connectTimeoutMs = positiveInteger('connectTimeoutMs', options.connectTimeoutMs);
    this.#keyPrefix = validKey(options.keyPrefix);
    this.#onOperation = options.onOperation ?? null;
  }

  connect(): Promise<void> {
    if (this.#closed) {
      return Promise.reject(
        new TransientStoreOperationError('connect', {
          cause: new Error('Redis transient store is closed'),
        }),
      );
    }
    if (this.#connecting !== undefined) return this.#connecting;

    this.#connecting = this.#execute(
      'connect',
      async (signal) => {
        const client = this.#client;
        if (client.isReady) return;
        if (client.isOpen) client.destroy();
        const abort = () => {
          // A canceled provider attempt can settle after the next connection starts.
          this.#activeClient = undefined;
          if (client.isOpen) client.destroy();
        };
        signal.addEventListener('abort', abort, { once: true });
        try {
          await client.connect();
        } finally {
          signal.removeEventListener('abort', abort);
          // A late socket can exist even when cancellation already cleared isOpen.
          if (signal.aborted) client.destroy();
        }
      },
      this.#connectTimeoutMs,
    ).finally(() => {
      this.#connecting = undefined;
    });
    return this.#connecting;
  }

  async ping(): Promise<void> {
    await this.#execute('ping', async (signal) => {
      await this.#client.withAbortSignal(signal).ping();
    });
  }

  async get(key: string): Promise<string | null> {
    return this.#execute('get', (signal) =>
      this.#client.withAbortSignal(signal).get(this.#qualifiedKey(key)),
    );
  }

  async getOrCreatePersistent(key: string, value: string): Promise<string> {
    return this.#execute('get-or-create-persistent', async (signal) => {
      const result = await this.#evalScript(
        signal,
        GET_OR_CREATE_PERSISTENT_SHA,
        GET_OR_CREATE_PERSISTENT_SCRIPT,
        [this.#qualifiedKey(key)],
        [value],
      );
      if (typeof result !== 'string') throw new Error('Redis returned an invalid persistent value');
      return result;
    });
  }

  async set(key: string, value: string, ttlMs: number): Promise<void> {
    positiveInteger('ttlMs', ttlMs);
    await this.#execute('set', async (signal) => {
      await this.#client.withAbortSignal(signal).set(this.#qualifiedKey(key), value, {
        expiration: { type: 'PX', value: ttlMs },
      });
    });
  }

  async delete(key: string): Promise<boolean> {
    return this.#execute(
      'delete',
      async (signal) =>
        (await this.#client.withAbortSignal(signal).del(this.#qualifiedKey(key))) > 0,
    );
  }

  async increment(key: string, ttlMs: number): Promise<TransientIncrementResult> {
    positiveInteger('ttlMs', ttlMs);
    return this.#execute('increment', async (signal) =>
      incrementResult(
        await this.#evalScript(
          signal,
          INCREMENT_WITH_TTL_SHA,
          INCREMENT_WITH_TTL_SCRIPT,
          [this.#qualifiedKey(key)],
          [ttlMs.toString()],
        ),
      ),
    );
  }

  async acquireLease(key: string, token: string, ttlMs: number): Promise<boolean> {
    if (!token) throw new Error('Lease token must not be empty');
    positiveInteger('ttlMs', ttlMs);
    return this.#execute(
      'acquire-lease',
      async (signal) =>
        (await this.#client.withAbortSignal(signal).set(this.#qualifiedKey(key), token, {
          condition: 'NX',
          expiration: { type: 'PX', value: ttlMs },
        })) === 'OK',
    );
  }

  async releaseLease(key: string, token: string): Promise<boolean> {
    if (!token) throw new Error('Lease token must not be empty');
    return this.#execute(
      'release-lease',
      async (signal) =>
        parsedInteger(
          await this.#evalScript(
            signal,
            RELEASE_LEASE_SHA,
            RELEASE_LEASE_SCRIPT,
            [this.#qualifiedKey(key)],
            [token],
          ),
          'lease release result',
        ) === 1,
    );
  }

  close(): void {
    if (this.#closed) return;
    this.#closed = true;
    if (this.#activeClient?.isOpen) this.#activeClient.destroy();
    this.#activeClient = undefined;
  }

  get #client(): RedisClientType {
    return (this.#activeClient ??= this.#createClient());
  }

  #qualifiedKey(key: string): string {
    return `${this.#keyPrefix}:${validKey(key)}`;
  }

  async #evalScript(
    signal: AbortSignal,
    sha1: string,
    script: string,
    keys: string[],
    args: string[],
  ): Promise<unknown> {
    const client = this.#client.withAbortSignal(signal);
    const options = { arguments: args, keys };
    if (typeof client.evalSha === 'function') {
      try {
        return await client.evalSha(sha1, options);
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : '';
        if (!message.includes('NOSCRIPT')) throw error;
      }
    }
    return client.eval(script, options);
  }

  async #execute<Result>(
    operation: TransientStoreOperationError['operation'],
    command: (signal: AbortSignal) => Promise<Result>,
    timeoutMs = this.#commandTimeoutMs,
  ): Promise<Result> {
    if (this.#closed) {
      throw new TransientStoreOperationError(operation, {
        cause: new Error('Redis transient store is closed'),
      });
    }
    const controller = new AbortController();
    const startedAt = performance.now();
    let outcome: TransientStoreOperationEvent['outcome'] = 'error';
    let timer: ReturnType<typeof setTimeout> | null = null;
    const timeout = new Promise<never>((_resolve, reject) => {
      const scheduledTimer = setTimeout(() => {
        controller.abort();
        reject(new Error('Redis command timed out'));
      }, timeoutMs);
      timer = scheduledTimer;
    });
    try {
      const commandPromise = command(controller.signal);
      // Prevent an unhandled rejection if the command rejects after the timeout wins the race.
      commandPromise.catch(() => {});
      const result = await Promise.race([commandPromise, timeout]);
      outcome = 'success';
      return result;
    } catch (error: unknown) {
      throw new TransientStoreOperationError(operation, { cause: error });
    } finally {
      if (timer !== null) clearTimeout(timer);
      try {
        this.#onOperation?.({
          durationMs: performance.now() - startedAt,
          operation,
          outcome,
        });
      } catch {
        // Telemetry must never change the transient store operation result.
      }
    }
  }
}
