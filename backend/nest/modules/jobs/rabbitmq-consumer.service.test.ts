import type { AMQPMessage } from '@cloudamqp/amqp-client';
import { afterEach, expect, test, vi } from 'vitest';
import type { GracefulShutdownRegistry } from '../../platform/graceful-shutdown.registry.ts';
import type { StructuredLogger } from '../../platform/structured-logger.ts';
import { RabbitMqConsumerService, type RabbitMqSubscription } from './rabbitmq-consumer.service.ts';
import type { MessageBrokerPublisher, RabbitMqService } from './rabbitmq.service.ts';

const { waitForRetry } = vi.hoisted(() => ({
  waitForRetry: vi.fn<(delayMs: number) => Promise<void>>(),
}));
vi.mock('node:timers/promises', () => ({ setTimeout: waitForRetry }));

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  waitForRetry.mockReset();
});

test('backs off requeues for database and retry publication errors, then resets on success', async () => {
  vi.stubEnv('RABBITMQ_URL', 'amqps://app:secret@rabbitmq:5671/zglosto');
  vi.stubEnv('RABBITMQ_TLS_CA_PATH', '/tmp/rabbitmq-ca.crt');
  vi.stubEnv('RABBITMQ_SERVER_NAME', 'rabbitmq');
  vi.stubEnv('RABBITMQ_RECONNECT_DELAY_MS', '1000');

  const consume = vi
    .fn<
      (
        queue: string,
        options: { noAck: boolean },
        deliver: (message: AMQPMessage) => void,
      ) => { tag: string }
    >()
    .mockReturnValue({ tag: 'consumer-1' });
  const channel = {
    basicConsume: consume,
    consumers: new Map([['consumer-1', {}]]),
    exchangeDeclare: vi.fn(),
    prefetch: vi.fn(),
    queueBind: vi.fn(),
    queueDeclare: vi.fn(),
  };
  const publishConfirmed = vi.fn().mockRejectedValue(new Error('broker unavailable'));
  const service = new RabbitMqConsumerService(
    { publishConfirmed } as unknown as MessageBrokerPublisher,
    { createChannel: async () => channel, closeChannel: vi.fn() } as unknown as RabbitMqService,
    { warn: vi.fn() } as unknown as StructuredLogger,
    { register: vi.fn() } as unknown as GracefulShutdownRegistry,
  );
  try {
    const handle = vi
      .fn<RabbitMqSubscription['handle']>()
      .mockRejectedValueOnce(new Error('database unavailable'))
      .mockResolvedValueOnce({ kind: 'retry', body: new Uint8Array(0), retryQueue: 'retry' })
      .mockResolvedValueOnce({ kind: 'ack' })
      .mockRejectedValueOnce(new Error('database unavailable again'));
    await service.subscribe({ consumerName: 'test', handle, prefetch: 1, queue: 'process' });
    const deliver = consume.mock.calls[0]![2];
    const ack = vi.fn();
    const nack = vi.fn();
    const message = { ack, nack, properties: {} } as unknown as AMQPMessage;

    const firstDelay: { finish?: () => void } = {};
    waitForRetry
      .mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            firstDelay.finish = resolve;
          }),
      )
      .mockImplementation(async () => {});
    deliver(message);
    await vi.waitFor(() => expect(waitForRetry).toHaveBeenCalledOnce());
    expect(nack).not.toHaveBeenCalled();
    expect(firstDelay.finish).toBeDefined();
    firstDelay.finish?.();
    await vi.waitFor(() => expect(nack).toHaveBeenCalledExactlyOnceWith(true));

    deliver(message);
    await vi.waitFor(() => expect(nack).toHaveBeenCalledTimes(2));
    expect(publishConfirmed).toHaveBeenCalledOnce();

    deliver(message);
    await vi.waitFor(() => expect(ack).toHaveBeenCalledOnce());

    deliver(message);
    await vi.waitFor(() => expect(nack).toHaveBeenCalledTimes(3));
    expect(waitForRetry.mock.calls.map(([delayMs]) => delayMs)).toEqual([1_000, 2_000, 1_000]);
  } finally {
    await service.close();
  }
});

async function subscribeForShutdown(handle: RabbitMqSubscription['handle']) {
  vi.stubEnv('RABBITMQ_URL', 'amqps://app:secret@rabbitmq:5671/zglosto');
  vi.stubEnv('RABBITMQ_TLS_CA_PATH', '/tmp/rabbitmq-ca.crt');
  vi.stubEnv('RABBITMQ_SERVER_NAME', 'rabbitmq');
  const order: string[] = [];
  let deliver: (message: AMQPMessage) => void = () => {};
  const consumers = new Map<string, unknown>();
  const channel = {
    closed: false,
    consumers,
    basicConsume: vi.fn(
      async (_queue: string, _options: unknown, callback: (message: AMQPMessage) => void) => {
        deliver = callback;
        const consumer = { cancel: async () => order.push('cancel'), tag: 'consumer-1' };
        consumers.set(consumer.tag, consumer);
        return consumer;
      },
    ),
    exchangeDeclare: vi.fn(),
    prefetch: vi.fn(),
    queueBind: vi.fn(),
    queueDeclare: vi.fn(),
  };
  const log = vi.fn();
  const warn = vi.fn();
  const service = new RabbitMqConsumerService(
    { publishConfirmed: vi.fn() } as unknown as MessageBrokerPublisher,
    {
      closeChannel: async () => order.push('close-channel'),
      createChannel: async () => channel,
    } as unknown as RabbitMqService,
    { log, warn } as unknown as StructuredLogger,
    { register: vi.fn() } as unknown as GracefulShutdownRegistry,
  );
  await service.subscribe({ consumerName: 'test', handle, prefetch: 1, queue: 'process' });
  const message = {
    ack: async () => order.push('ack'),
    nack: vi.fn(),
    properties: {},
  } as unknown as AMQPMessage;
  return { channel, deliver: () => deliver(message), log, order, service, warn };
}

test('cancels consumers and acknowledges in-flight work before closing channels', async () => {
  let finish: () => void = () => {};
  const handle = vi.fn<RabbitMqSubscription['handle']>(
    () =>
      new Promise((resolve) => {
        finish = () => resolve({ kind: 'ack' });
      }),
  );
  const { deliver, order, service } = await subscribeForShutdown(handle);
  deliver();
  await vi.waitFor(() => expect(handle).toHaveBeenCalledOnce());

  const closing = service.close();
  await vi.waitFor(() => expect(order).toEqual(['cancel']));
  deliver();
  finish();
  await closing;

  expect(order).toEqual(['cancel', 'ack', 'close-channel']);
  expect(handle).toHaveBeenCalledOnce();
});

test('closes channels after the drain limit when a delivery hangs', async () => {
  const handle = vi.fn<RabbitMqSubscription['handle']>(() => new Promise(() => {}));
  const { deliver, order, service, warn } = await subscribeForShutdown(handle);
  deliver();
  await vi.waitFor(() => expect(handle).toHaveBeenCalledOnce());
  vi.useFakeTimers();

  const closing = service.close();
  await vi.advanceTimersByTimeAsync(20_000);
  await closing;

  expect(order).toEqual(['cancel', 'close-channel']);
  expect(warn).toHaveBeenCalledWith(
    { event: 'rabbitmq.consumer.drain_timeout', inFlight: 1 },
    RabbitMqConsumerService.name,
  );
});

test('is healthy only while every registered consumer channel is open', async () => {
  const { channel, service } = await subscribeForShutdown(async () => ({ kind: 'ack' }));
  await expect(service.check()).resolves.toBeUndefined();
  channel.closed = true;
  await expect(service.check()).rejects.toThrow('RabbitMQ consumer is not active: test');
  await service.close();
  await expect(service.check()).rejects.toThrow('No RabbitMQ consumer is registered');
});

test('replaces a consumer cancelled by the broker while its channel stays open', async () => {
  vi.useFakeTimers();
  vi.stubEnv('RABBITMQ_RECONNECT_DELAY_MS', '1000');
  const { channel, log, order, service, warn } = await subscribeForShutdown(async () => ({
    kind: 'ack',
  }));
  // The client library removes a consumer after a server-sent basic.cancel.
  channel.consumers.clear();
  await expect(service.check()).rejects.toThrow('RabbitMQ consumer is not active: test');

  await vi.advanceTimersByTimeAsync(1_000);

  expect(order).toEqual(['close-channel']);
  expect(channel.basicConsume).toHaveBeenCalledTimes(2);
  await expect(service.check()).resolves.toBeUndefined();
  expect(log).toHaveBeenCalledWith(
    { consumer: 'test', event: 'rabbitmq.consumer.recovered' },
    RabbitMqConsumerService.name,
  );
  expect(warn).not.toHaveBeenCalled();

  await vi.advanceTimersByTimeAsync(1_000);
  expect(channel.basicConsume).toHaveBeenCalledTimes(2);
  await service.close();
});
