import { Injectable, OnModuleInit } from '@nestjs/common';
import { EventEmitter } from 'node:events';
import { EntityManager } from 'typeorm';

import { QueueService } from '@/platform/queue.service';

const QUEUE_TYPE = 'domain-event';

/** Something that happened, and the users who should hear about it. */
export interface DomainEvent {
  type: string;
  userIds: string[];
  data: Record<string, unknown>;
}

export type EventSubscriber = (
  manager: EntityManager,
  event: DomainEvent,
) => Promise<(() => void) | void>;

/** Signals are delivered at once and only within this process, for caches and live updates. */
export interface Signals {
  'matching.changed': undefined;
  'message.created': { userIds: string[]; message: Record<string, unknown> };
  'account.closed': { userId: string };
}

/** Lets modules react to each other without direct coupling (FR-45). */
@Injectable()
export class DomainEvents implements OnModuleInit {
  private readonly subscribers: EventSubscriber[] = [];
  private readonly emitter = new EventEmitter();

  constructor(private readonly queueService: QueueService) {}

  onModuleInit(): void {
    this.queueService.register(QUEUE_TYPE, async (manager, payload) => {
      const callbacks: Array<(() => void) | void> = [];
      for (const subscriber of this.subscribers) {
        callbacks.push(await subscriber(manager, payload as unknown as DomainEvent));
      }
      return () => callbacks.forEach((callback) => callback?.());
    });
  }

  subscribe(subscriber: EventSubscriber): void {
    this.subscribers.push(subscriber);
  }

  /** Stores the event in the caller's transaction; subscribers run shortly after it commits. */
  async publish(
    manager: EntityManager,
    type: string,
    userIds: Array<string | null>,
    data: Record<string, unknown> = {},
  ): Promise<void> {
    const recipients = [...new Set(userIds.filter((id): id is string => id !== null))];
    if (recipients.length === 0) return;
    await this.queueService.add(manager, QUEUE_TYPE, { type, userIds: recipients, data });
  }

  signal<K extends keyof Signals>(name: K, payload: Signals[K]): void {
    this.emitter.emit(name, payload);
  }

  onSignal<K extends keyof Signals>(name: K, listener: (payload: Signals[K]) => void): void {
    this.emitter.on(name, listener);
  }
}
