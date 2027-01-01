import { ConflictException, Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { DataSource, EntityManager } from 'typeorm';

import { sqlOne } from '@/common/database/sql';
import { inTransaction } from '@/common/database/transaction';

/** Makes money requests safe to repeat (FR-19.4). */
@Injectable()
export class IdempotencyService {
  constructor(private readonly dataSource: DataSource) {}

  /**
   * Runs the work once for each user and key, in one transaction with its stored outcome.
   * A simultaneous repeat waits for the first request and then returns the same outcome.
   * A failed request stores nothing, so the same key can be tried again.
   */
  async run<T>(
    userId: string,
    key: string,
    operation: string,
    request: unknown,
    work: (manager: EntityManager) => Promise<T>,
  ): Promise<T> {
    const fingerprint = `${operation}:${createHash('sha256')
      .update(JSON.stringify(request ?? null))
      .digest('hex')}`;
    return inTransaction(this.dataSource, async (manager) => {
      const claimed = await sqlOne(
        manager,
        `INSERT INTO idempotency_keys (user_id, key, operation) VALUES ($1, $2, $3)
         ON CONFLICT DO NOTHING RETURNING key`,
        [userId, key, fingerprint],
      );
      if (!claimed) {
        const stored = await sqlOne<{ operation: string; response: T }>(
          manager,
          'SELECT operation, response FROM idempotency_keys WHERE user_id = $1 AND key = $2',
          [userId, key],
        );
        if (stored?.operation !== fingerprint) {
          throw new ConflictException(
            'This Idempotency-Key was already used for a different request. Send a new key.',
          );
        }
        return stored.response;
      }
      const response = await work(manager);
      await manager.query(
        'UPDATE idempotency_keys SET response = $3 WHERE user_id = $1 AND key = $2',
        [userId, key, JSON.stringify(response ?? null)],
      );
      return response;
    });
  }
}
