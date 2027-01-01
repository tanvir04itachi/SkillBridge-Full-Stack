import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Interval } from '@nestjs/schedule';
import { DataSource, EntityManager } from 'typeorm';

import { sqlOne, sqlPage, SqlParams } from '@/common/database/sql';
import { CursorPage, CursorPageQueryDto } from '@/common/pagination/cursor-page';
import { QueueItem } from '@/database/entities/platform.entities';

const POLL_MS = 1000;
const MAX_RETRIES = 3;
const BATCH_LIMIT = 200;

export type QueuePayload = Record<string, unknown>;
/** Works inside the item's transaction. The returned function runs after a successful commit. */
export type QueueHandler = (
  manager: EntityManager,
  payload: QueuePayload,
) => Promise<(() => void) | void>;

/** Deferred work stored in PostgreSQL, so it survives a restart (FR-44). */
@Injectable()
export class QueueService {
  private readonly logger = new Logger(QueueService.name);
  private readonly handlers = new Map<string, QueueHandler>();
  private running = false;

  constructor(
    private readonly dataSource: DataSource,
    private readonly configService: ConfigService,
  ) {}

  register(type: string, handler: QueueHandler): void {
    this.handlers.set(type, handler);
  }

  /** Adds work as part of the caller's transaction: it runs only if that transaction commits. */
  async add(
    manager: EntityManager,
    type: string,
    payload: QueuePayload,
    runAt: Date = new Date(),
  ): Promise<void> {
    await manager.insert(QueueItem, { type, payload: payload as never, runAt });
  }

  @Interval(POLL_MS)
  async poll(): Promise<void> {
    if (this.running || !this.configService.get<boolean>('backgroundJobs')) return;
    this.running = true;
    try {
      await this.drain();
    } catch (error) {
      this.logger.error('Could not read the queue.', (error as Error).stack);
    } finally {
      this.running = false;
    }
  }

  /** Processes everything that is due and returns how many items were handled. */
  async drain(): Promise<number> {
    let handled = 0;
    while (handled < BATCH_LIMIT && (await this.processNext())) handled += 1;
    return handled;
  }

  async depth(): Promise<{ pending: number; dead: number }> {
    const row = await sqlOne<{ pending: number; dead: number }>(
      this.dataSource,
      `SELECT count(*) FILTER (WHERE status = 'PENDING') AS pending,
              count(*) FILTER (WHERE status = 'DEAD') AS dead
       FROM job_queue WHERE status IN ('PENDING', 'DEAD')`,
    );
    return row ?? { pending: 0, dead: 0 };
  }

  async listFailed(page: CursorPageQueryDto): Promise<CursorPage<unknown>> {
    return sqlPage(
      this.dataSource,
      {
        // Payloads can hold private text, so only the metadata is shown.
        fields: 'q.id, q.type, q.attempts, q.last_error, q.created_at, q.finished_at',
        from: 'job_queue q',
        where: ["q.status = 'DEAD'"],
        params: new SqlParams(),
        at: 'q.created_at',
        id: 'q.id',
      },
      page,
    );
  }

  async retryFailed(id: string): Promise<void> {
    const result = await this.dataSource
      .getRepository(QueueItem)
      .update(
        { id, status: 'DEAD' },
        { status: 'PENDING', attempts: 0, runAt: new Date(), finishedAt: null },
      );
    if (!result.affected) throw new NotFoundException('Failed queue item not found.');
  }

  /**
   * SKIP LOCKED lets several workers share the queue without taking the same item.
   * The item stays locked until its result is saved, also when the work fails.
   */
  private async processNext(): Promise<boolean> {
    const result = await this.dataSource.transaction(async (manager) => {
      const item = await sqlOne<QueueItem>(
        manager,
        `SELECT id, type, payload, attempts FROM job_queue
         WHERE status = 'PENDING' AND run_at <= now()
         ORDER BY run_at, created_at, id LIMIT 1 FOR UPDATE SKIP LOCKED`,
      );
      if (!item) return null;
      try {
        const handler = this.handlers.get(item.type);
        if (!handler) throw new Error(`No handler is registered for "${item.type}".`);
        // A nested transaction is a savepoint: only the failed work is undone.
        const afterCommit = await manager.transaction((nested) => handler(nested, item.payload));
        await manager.update(QueueItem, item.id, { status: 'DONE', finishedAt: new Date() });
        return { afterCommit };
      } catch (error) {
        await this.recordFailure(manager, item, error as Error);
        return {};
      }
    });
    result?.afterCommit?.();
    return result !== null;
  }

  private async recordFailure(
    manager: EntityManager,
    item: QueueItem,
    error: Error,
  ): Promise<void> {
    const attempts = item.attempts + 1;
    const isDead = attempts > MAX_RETRIES;
    this.logger.error(`Queue item ${item.id} (${item.type}) failed.`, error.stack);
    await manager.update(QueueItem, item.id, {
      attempts,
      lastError: error.message.slice(0, 1000),
      status: isDead ? 'DEAD' : 'PENDING',
      finishedAt: isDead ? new Date() : null,
      runAt: new Date(Date.now() + 2 ** attempts * 5000),
    });
  }
}
