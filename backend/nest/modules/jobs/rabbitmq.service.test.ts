import type { AMQPMessage } from '@cloudamqp/amqp-client';
import { MEDIA_PROCESSING_TOPOLOGY_V1 } from '@zglosto/contracts';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { GracefulShutdownRegistry } from '../../platform/graceful-shutdown.registry.ts';
import type { PlatformEnvironment } from '../../platform/environment.ts';
import type { StructuredLogger } from '../../platform/structured-logger.ts';
import { RabbitMqService, type BrokerPublication } from './rabbitmq.service.ts';

const mocks = vi.hoisted(() => ({
  clients: [] as { closed: boolean; ondisconnect: (error?: Error) => void }[],
  declareTopology: vi.fn(async () => {}),
  exchangeDeclare: vi.fn(async () => {}),
  returned: [] as string[],
}));

vi.mock('node:fs', () => ({ readFileSync: () => Buffer.from('ca') }));
vi.mock('./rabbitmq-topology.ts', () => ({ declareRabbitMqTopology: mocks.declareTopology }));
vi.mock('@cloudamqp/amqp-client', () => ({
  AMQPClient: class {
    closed = false;
    ondisconnect: (error?: Error) => void = () => {};

    constructor() {
      mocks.clients.push(this);
    }

    async connect(): Promise<void> {}
    async close(): Promise<void> {}

    async channel() {
      const channel = {
        basicPublish: async () => {
          for (const messageId of mocks.returned.splice(0)) {
            channel.onReturn({ properties: { messageId } } as AMQPMessage);
          }
        },
        close: async () => {},
        confirmSelect: async () => {},
        connection: this,
        exchangeDeclare: mocks.exchangeDeclare,
        onReturn: (_message: AMQPMessage): void => {},
      };
      return channel;
    }
  },
}));

const publication: BrokerPublication = {
  body: new Uint8Array(0),
  correlationId: 'correlation',
  exchange: 'exchange',
  messageId: 'message',
  messageType: 'type',
  routingKey: 'key',
  traceparent: null,
};

function createService(): RabbitMqService {
  return new RabbitMqService(
    { register: vi.fn() } as unknown as GracefulShutdownRegistry,
    { warn: vi.fn() } as unknown as StructuredLogger,
    { serviceName: 'backend' } as PlatformEnvironment,
  );
}

beforeEach(() => {
  vi.stubEnv('RABBITMQ_URL', 'amqps://app:secret@rabbitmq:5671/zglosto');
  vi.stubEnv('RABBITMQ_TLS_CA_PATH', '/tmp/rabbitmq-ca.crt');
  vi.stubEnv('RABBITMQ_SERVER_NAME', 'rabbitmq');
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
  mocks.clients.length = 0;
});

test('declares topology once per connection and checks it passively', async () => {
  const service = createService();
  await service.publishConfirmed([publication]);
  await service.publishConfirmed([publication]);
  await service.check();
  await service.check();

  expect(mocks.declareTopology).toHaveBeenCalledOnce();
  expect(mocks.exchangeDeclare).toHaveBeenCalledTimes(2);
  expect(mocks.exchangeDeclare).toHaveBeenCalledWith(
    MEDIA_PROCESSING_TOPOLOGY_V1.exchange,
    'topic',
    {
      passive: true,
    },
  );
  await service.close();
});

test('declares topology again after a reconnect', async () => {
  const service = createService();
  await service.check();
  const first = mocks.clients[0]!;
  first.closed = true;
  first.ondisconnect();
  await service.check();

  expect(mocks.clients).toHaveLength(2);
  expect(mocks.declareTopology).toHaveBeenCalledTimes(2);
  await service.close();
});

test('declares topology again after a failed passive check or an unroutable message', async () => {
  const service = createService();
  mocks.exchangeDeclare.mockRejectedValueOnce(new Error('NOT_FOUND'));
  await expect(service.check()).rejects.toThrow('NOT_FOUND');
  await service.publishConfirmed([publication]);
  expect(mocks.declareTopology).toHaveBeenCalledTimes(2);

  mocks.returned.push('message');
  await expect(service.publishConfirmed([publication])).rejects.toThrow('unroutable');
  await service.publishConfirmed([publication]);
  expect(mocks.declareTopology).toHaveBeenCalledTimes(3);
  await service.close();
});
