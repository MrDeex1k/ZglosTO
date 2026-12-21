import { describe, expect, it, vi } from 'vitest';
import { declareRabbitMqTopology, type RabbitMqTopologyChannel } from './rabbitmq-topology.ts';

describe('declareRabbitMqTopology', () => {
  it('declares durable quorum main, retry and dead-letter queues', async () => {
    const channel: RabbitMqTopologyChannel = {
      exchangeDeclare: vi.fn().mockResolvedValue({}),
      queueDeclare: vi.fn().mockResolvedValue({}),
      queueBind: vi.fn().mockResolvedValue({}),
    };

    await declareRabbitMqTopology(channel);

    expect(channel.exchangeDeclare).toHaveBeenCalledTimes(4);
    expect(channel.queueDeclare).toHaveBeenCalledTimes(10);
    expect(channel.queueBind).toHaveBeenCalledTimes(4);
    for (const [queue, exchange, routingKey] of [
      ['zglosto.media.process.v1', 'zglosto.media.dlx.v1', 'media.image.process.dead.v1'],
      ['zglosto.llm.classify.v1', 'zglosto.llm.dlx.v1', 'llm.classify.dead.v1'],
    ]) {
      expect(channel.queueDeclare).toHaveBeenCalledWith(
        queue,
        { durable: true },
        {
          'x-dead-letter-exchange': exchange,
          'x-dead-letter-routing-key': routingKey,
          'x-delivery-limit': 20,
          'x-queue-type': 'quorum',
        },
      );
    }
    expect(channel.queueDeclare).toHaveBeenCalledWith(
      'zglosto.media.process.retry.5s.v1',
      { durable: true },
      {
        'x-dead-letter-exchange': 'zglosto.media.v1',
        'x-dead-letter-routing-key': 'media.image.process.v1',
        'x-message-ttl': 5_000,
        'x-queue-type': 'quorum',
      },
    );
  });
});
