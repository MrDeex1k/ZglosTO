import { setTimeout as waitForRetry } from 'node:timers/promises';
import { Injectable } from '@nestjs/common';
import type { AMQPChannel, AMQPConsumer, AMQPMessage } from '@cloudamqp/amqp-client';
import {
  addCounter,
  extractedTraceContext,
  recordHistogram,
  withSpan,
} from '@zglosto/observability';
import { validateRabbitMqEnvironment } from '../../../config/env.ts';
import { GracefulShutdownRegistry } from '../../platform/graceful-shutdown.registry.ts';
import { StructuredLogger } from '../../platform/structured-logger.ts';
import { MessageBrokerPublisher, RabbitMqService } from './rabbitmq.service.ts';
import { declareRabbitMqTopology } from './rabbitmq-topology.ts';

// Fits the 30 s container grace period together with the channel and connection close limits.
const DRAIN_TIMEOUT_MS = 20_000;

export type MessageDisposition =
  | { kind: 'ack' }
  | { kind: 'dead-letter' }
  | { body: Uint8Array; kind: 'retry'; retryQueue: string };

export interface RabbitMqDelivery {
  body: Uint8Array;
  correlationId: string;
  messageId: string;
  messageType: string;
  traceparent: string | null;
}

export interface RabbitMqSubscription {
  consumerName: string;
  handle(message: RabbitMqDelivery): Promise<MessageDisposition>;
  prefetch: number;
  queue: string;
}

interface SubscriptionRegistration {
  channel: AMQPChannel | null;
  consecutiveFailures: number;
  consumer: AMQPConsumer | null;
  definition: RabbitMqSubscription;
}

@Injectable()
export class RabbitMqConsumerService {
  private readonly subscriptions = new Map<string, SubscriptionRegistration>();
  private readonly inFlight = new Set<Promise<void>>();
  private readonly shutdownSignal = new AbortController();
  private supervisor: NodeJS.Timeout | null = null;
  private activeReconciliation: Promise<void> | null = null;
  private stopping = false;

  constructor(
    private readonly broker: MessageBrokerPublisher,
    private readonly rabbitMq: RabbitMqService,
    private readonly logger: StructuredLogger,
    shutdown: GracefulShutdownRegistry,
  ) {
    shutdown.register({ name: 'rabbitmq-consumers', close: () => this.close() });
  }

  async subscribe(subscription: RabbitMqSubscription): Promise<void> {
    if (this.stopping) throw new Error('RabbitMQ consumers are stopping');
    if (this.subscriptions.has(subscription.consumerName)) {
      throw new Error(`RabbitMQ consumer is already registered: ${subscription.consumerName}`);
    }
    const registration: SubscriptionRegistration = {
      channel: null,
      consecutiveFailures: 0,
      consumer: null,
      definition: subscription,
    };
    this.subscriptions.set(subscription.consumerName, registration);
    try {
      await this.activate(registration);
    } catch (error: unknown) {
      this.logger.warn(
        {
          consumer: subscription.consumerName,
          error: error instanceof Error ? error.message : 'unknown',
          event: 'rabbitmq.consumer.initial_connection_failed',
        },
        RabbitMqConsumerService.name,
      );
    }
    this.scheduleSupervisor();
  }

  async check(): Promise<void> {
    if (this.subscriptions.size === 0) throw new Error('No RabbitMQ consumer is registered');
    for (const registration of this.subscriptions.values()) {
      if (!this.isActive(registration)) {
        throw new Error(`RabbitMQ consumer is not active: ${registration.definition.consumerName}`);
      }
    }
  }

  /** The broker can cancel a consumer, e.g. when its queue is deleted, and keep the channel open. */
  private isActive({ channel, consumer }: SubscriptionRegistration): boolean {
    return (
      channel !== null &&
      !channel.closed &&
      consumer !== null &&
      channel.consumers.has(consumer.tag)
    );
  }

  private async activate(registration: SubscriptionRegistration): Promise<void> {
    const channel = await this.rabbitMq.createChannel();
    try {
      await declareRabbitMqTopology(channel);
      await channel.prefetch(registration.definition.prefetch);
      registration.consumer = await channel.basicConsume(
        registration.definition.queue,
        { noAck: false },
        (message) => this.trackDelivery(message, registration),
      );
      registration.channel = channel;
    } catch (error: unknown) {
      await this.rabbitMq.closeChannel(channel);
      throw error;
    }
  }

  async close(): Promise<void> {
    if (this.stopping) return;
    this.stopping = true;
    this.shutdownSignal.abort();
    if (this.supervisor !== null) clearTimeout(this.supervisor);
    this.supervisor = null;
    await this.activeReconciliation;
    await this.drainDeliveries();
    const channels = [...this.subscriptions.values()].flatMap(({ channel }) =>
      channel === null ? [] : [channel],
    );
    this.subscriptions.clear();
    await Promise.all(channels.map((channel) => this.rabbitMq.closeChannel(channel)));
  }

  private trackDelivery(message: AMQPMessage, registration: SubscriptionRegistration): void {
    // Closing the channel returns deliveries that arrive during shutdown to the queue.
    if (this.stopping) return;
    const delivery = this.handleDelivery(message, registration).finally(() => {
      this.inFlight.delete(delivery);
    });
    this.inFlight.add(delivery);
  }

  private async drainDeliveries(): Promise<void> {
    const drained = (async (): Promise<true> => {
      await Promise.allSettled(
        [...this.subscriptions.values()].map(async ({ consumer }) => consumer?.cancel()),
      );
      await Promise.allSettled(this.inFlight);
      return true;
    })();
    let timer: NodeJS.Timeout | null = null;
    const timeout = new Promise<false>((resolve) => {
      timer = setTimeout(() => resolve(false), DRAIN_TIMEOUT_MS);
    });
    const completed = await Promise.race([drained, timeout]);
    if (timer !== null) clearTimeout(timer);
    if (!completed) {
      this.logger.warn(
        { event: 'rabbitmq.consumer.drain_timeout', inFlight: this.inFlight.size },
        RabbitMqConsumerService.name,
      );
    }
  }

  private scheduleSupervisor(): void {
    if (this.stopping || this.supervisor !== null || this.subscriptions.size === 0) return;
    const delay = validateRabbitMqEnvironment().reconnectDelayMs;
    this.supervisor = setTimeout(() => {
      this.supervisor = null;
      this.activeReconciliation = this.reconcileSubscriptions().finally(() => {
        this.activeReconciliation = null;
        this.scheduleSupervisor();
      });
    }, delay);
  }

  private async reconcileSubscriptions(): Promise<void> {
    for (const registration of this.subscriptions.values()) {
      if (this.stopping) return;
      if (this.isActive(registration)) continue;
      const previousChannel = registration.channel;
      registration.channel = null;
      registration.consumer = null;
      try {
        if (previousChannel !== null && !previousChannel.closed) {
          // Closing the channel returns its unacknowledged deliveries to the queue.
          // oxlint-disable-next-line no-await-in-loop -- Each durable subscription recovers independently.
          await this.rabbitMq.closeChannel(previousChannel);
        }
        // oxlint-disable-next-line no-await-in-loop -- Each durable subscription recovers independently.
        await this.activate(registration);
        this.logger.log(
          {
            consumer: registration.definition.consumerName,
            event: 'rabbitmq.consumer.recovered',
          },
          RabbitMqConsumerService.name,
        );
      } catch (error: unknown) {
        this.logger.warn(
          {
            consumer: registration.definition.consumerName,
            error: error instanceof Error ? error.message : 'unknown',
            event: 'rabbitmq.consumer.recovery_failed',
          },
          RabbitMqConsumerService.name,
        );
      }
    }
  }

  private async handleDelivery(
    message: AMQPMessage,
    registration: SubscriptionRegistration,
  ): Promise<void> {
    const subscription = registration.definition;
    try {
      const body = message.body ?? new Uint8Array();
      const headers = this.stringHeaders(message.properties.headers);
      const startedAt = performance.now();
      const disposition = await withSpan(
        `rabbitmq ${subscription.queue} process`,
        {
          'messaging.destination.name': subscription.queue,
          'messaging.operation.name': 'process',
          'messaging.system': 'rabbitmq',
        },
        () =>
          subscription.handle({
            body,
            correlationId: this.stringProperty(message.properties.correlationId),
            messageId: this.stringProperty(message.properties.messageId),
            messageType: this.stringProperty(message.properties.type),
            traceparent: headers.traceparent ?? null,
          }),
        extractedTraceContext(headers),
      );
      const metricAttributes = {
        consumer: subscription.consumerName,
        disposition: disposition.kind,
        queue: subscription.queue,
      };
      addCounter('zglosto_rabbitmq_messages_consumed', 1, metricAttributes);
      recordHistogram(
        'zglosto_rabbitmq_processing_duration_seconds',
        (performance.now() - startedAt) / 1_000,
        metricAttributes,
      );
      if (disposition.kind === 'ack') {
        await message.ack();
        registration.consecutiveFailures = 0;
        return;
      }
      if (disposition.kind === 'dead-letter') {
        await message.nack(false);
        registration.consecutiveFailures = 0;
        return;
      }

      await this.broker.publishConfirmed([
        {
          body: disposition.body,
          correlationId: this.stringProperty(message.properties.correlationId),
          exchange: '',
          messageId: this.stringProperty(message.properties.messageId),
          messageType: this.stringProperty(message.properties.type),
          routingKey: disposition.retryQueue,
          traceparent: headers.traceparent ?? null,
        },
      ]);
      await message.ack();
      registration.consecutiveFailures = 0;
    } catch (error: unknown) {
      if (this.stopping) return;
      registration.consecutiveFailures = Math.min(registration.consecutiveFailures + 1, 6);
      const baseDelayMs = validateRabbitMqEnvironment().reconnectDelayMs;
      const retryDelayMs = Math.min(
        Math.max(30_000, baseDelayMs),
        baseDelayMs * 2 ** (registration.consecutiveFailures - 1),
      );
      this.logger.warn(
        {
          consumer: subscription.consumerName,
          error: error instanceof Error ? error.message : 'unknown',
          event: 'rabbitmq.delivery.failed',
          retryDelayMs,
        },
        RabbitMqConsumerService.name,
      );
      // Leave the delivery unacked during the delay. Prefetch bounds the number
      // of waiting deliveries and closing the channel returns them to RabbitMQ.
      try {
        await waitForRetry(retryDelayMs, null, {
          signal: this.shutdownSignal.signal,
          ref: false,
        });
        if (!this.stopping) await message.nack(true);
      } catch {
        if (this.stopping) return;
        this.logger.warn(
          { consumer: subscription.consumerName, event: 'rabbitmq.delivery.requeue_failed' },
          RabbitMqConsumerService.name,
        );
      }
    }
  }

  private stringProperty(value: unknown): string {
    return typeof value === 'string' ? value : '';
  }

  private stringHeaders(value: unknown): Record<string, string> {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return {};
    return Object.fromEntries(
      Object.entries(value).flatMap(([key, entry]: [string, unknown]) =>
        typeof entry === 'string' ? [[key, entry]] : [],
      ),
    );
  }
}
