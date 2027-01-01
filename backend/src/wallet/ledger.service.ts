import { ConflictException, Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';

import { sql, sqlOne, sqlPage, SqlParams } from '@/common/database/sql';
import { CursorPage, CursorPageQueryDto } from '@/common/pagination/cursor-page';
import { Actor } from '@/common/types/actor.type';
import { isDuplicateError } from '@/common/utils/database-errors';
import {
  LedgerBucket,
  LedgerDirection,
  LedgerEntry,
  LedgerTransaction,
  SystemAccountCode,
  Wallet,
} from '@/database/entities/money.entities';

export interface LedgerLine {
  account: { userId: string; bucket: LedgerBucket } | { system: SystemAccountCode };
  direction: LedgerDirection;
  amountPoisha: number;
}

export interface Posting {
  type: string;
  /** Names the business event. The database refuses a second posting with the same key. */
  key: string;
  contractId?: string;
  actor: Actor;
  lines: LedgerLine[];
}

export const available = (userId: string): LedgerLine['account'] => ({
  userId,
  bucket: 'AVAILABLE',
});
export const locked = (userId: string): LedgerLine['account'] => ({ userId, bucket: 'LOCKED' });
export const system = (code: SystemAccountCode): LedgerLine['account'] => ({ system: code });

/** Builds one side of a posting and drops zero amounts, such as a fee of nothing. */
export function line(
  direction: LedgerDirection,
  account: LedgerLine['account'],
  amountPoisha: number,
): LedgerLine[] {
  return amountPoisha === 0 ? [] : [{ account, direction, amountPoisha }];
}

/** Double-entry ledger. It is the only code that changes a balance (FR-18). */
@Injectable()
export class LedgerService {
  constructor(private readonly dataSource: DataSource) {}

  /**
   * Records one balanced movement and updates the balances in the caller's transaction.
   * Throws a conflict when a balance would become negative or the event was already recorded.
   */
  async post(manager: EntityManager, posting: Posting): Promise<void> {
    this.assertBalanced(posting.lines);
    if (!manager.queryRunner?.isTransactionActive) {
      throw new Error('Money can only move inside a database transaction.');
    }

    const wallets = await this.lockWallets(
      manager,
      posting.lines.flatMap(({ account }) => ('userId' in account ? [account.userId] : [])),
    );
    let transactionId: string;
    try {
      const saved = await manager.getRepository(LedgerTransaction).save({
        type: posting.type,
        idempotencyKey: posting.key,
        contractId: posting.contractId ?? null,
        actorId: posting.actor.id,
      });
      transactionId = saved.id;
    } catch (error) {
      if (isDuplicateError(error)) {
        throw new ConflictException('This payment was already processed. Refresh the page.');
      }
      throw error;
    }

    const entries: Array<Partial<LedgerEntry>> = [];
    for (const { account, direction, amountPoisha } of posting.lines) {
      const base = { transactionId, direction, amountPoisha };
      if ('system' in account) {
        entries.push({ ...base, systemAccount: account.system });
        continue;
      }
      const wallet = wallets.get(account.userId) as Wallet;
      const change = direction === 'CREDIT' ? amountPoisha : -amountPoisha;
      const field = account.bucket === 'AVAILABLE' ? 'availablePoisha' : 'lockedPoisha';
      wallet[field] += change;
      if (wallet[field] < 0) {
        throw new ConflictException('The wallet balance is too low for this action.');
      }
      entries.push({ ...base, walletId: wallet.id, bucket: account.bucket });
    }
    await manager.insert(LedgerEntry, entries);
    for (const wallet of wallets.values()) {
      await manager.update(Wallet, wallet.id, {
        availablePoisha: wallet.availablePoisha,
        lockedPoisha: wallet.lockedPoisha,
      });
    }
  }

  async getWallet(userId: string, manager?: EntityManager): Promise<Wallet> {
    const runner = manager ?? this.dataSource.manager;
    await this.ensureWallets(runner, [userId]);
    return runner.findOneByOrFail(Wallet, { userId });
  }

  /** Locks the wallet, so the balance stays the same until the transaction ends. */
  async lockWallet(manager: EntityManager, userId: string): Promise<Wallet> {
    return (await this.lockWallets(manager, [userId])).get(userId) as Wallet;
  }

  async listEntries(userId: string, page: CursorPageQueryDto): Promise<CursorPage<unknown>> {
    const params = new SqlParams();
    return sqlPage(
      this.dataSource,
      {
        fields: `l.id, l.transaction_id, t.type, t.contract_id, l.bucket, l.direction,
                 l.amount_poisha, l.created_at`,
        from: `ledger_entries l JOIN transactions t ON t.id = l.transaction_id
               JOIN wallets w ON w.id = l.wallet_id`,
        where: [`w.user_id = ${params.add(userId)}`],
        params,
        at: 'l.created_at',
        id: 'l.id',
      },
      page,
    );
  }

  /** Compares every balance with the ledger, which always wins (FR-42, BR-17). */
  async reconcile() {
    const [mismatches, totals] = await Promise.all([
      sql<Record<string, unknown>>(
        this.dataSource,
        `SELECT * FROM (
           SELECT w.id AS wallet_id, w.user_id, w.available_poisha, w.locked_poisha,
             COALESCE(SUM(CASE l.direction WHEN 'CREDIT' THEN l.amount_poisha ELSE -l.amount_poisha END)
               FILTER (WHERE l.bucket = 'AVAILABLE'), 0) AS ledger_available_poisha,
             COALESCE(SUM(CASE l.direction WHEN 'CREDIT' THEN l.amount_poisha ELSE -l.amount_poisha END)
               FILTER (WHERE l.bucket = 'LOCKED'), 0) AS ledger_locked_poisha
           FROM wallets w LEFT JOIN ledger_entries l ON l.wallet_id = w.id GROUP BY w.id
         ) balances
         WHERE available_poisha <> ledger_available_poisha OR locked_poisha <> ledger_locked_poisha
         ORDER BY wallet_id LIMIT 100`,
      ),
      sqlOne<Record<string, number>>(
        this.dataSource,
        `SELECT
           (SELECT count(*) FROM wallets) AS wallets_checked,
           (SELECT COALESCE(SUM(available_poisha), 0) FROM wallets) AS wallet_available_poisha,
           (SELECT COALESCE(SUM(locked_poisha), 0) FROM wallets) AS wallet_locked_poisha,
           (SELECT COALESCE(SUM(amount_poisha), 0) FROM escrows WHERE status IN ('FUNDED', 'HELD'))
             + (SELECT COALESCE(SUM(amount_poisha), 0) FROM payouts WHERE status = 'PENDING')
             AS expected_locked_poisha,
           COALESCE(SUM(amount_poisha) FILTER (WHERE direction = 'DEBIT'), 0) AS debit_poisha,
           COALESCE(SUM(amount_poisha) FILTER (WHERE direction = 'CREDIT'), 0) AS credit_poisha,
           COALESCE(SUM(CASE direction WHEN 'CREDIT' THEN amount_poisha ELSE -amount_poisha END)
             FILTER (WHERE system_account = 'PLATFORM_REVENUE'), 0) AS platform_revenue_poisha,
           COALESCE(SUM(CASE direction WHEN 'DEBIT' THEN amount_poisha ELSE -amount_poisha END)
             FILTER (WHERE system_account = 'GATEWAY_CLEARING'), 0) AS gateway_balance_poisha
         FROM ledger_entries`,
      ),
    ]);
    const sums = totals as Record<string, number>;
    return {
      isBalanced:
        mismatches.length === 0 &&
        sums.debitPoisha === sums.creditPoisha &&
        sums.walletLockedPoisha === sums.expectedLockedPoisha,
      checkedAt: new Date(),
      totals: sums,
      mismatches,
    };
  }

  private assertBalanced(lines: LedgerLine[]): void {
    let difference = 0;
    for (const { direction, amountPoisha } of lines) {
      if (!Number.isSafeInteger(amountPoisha) || amountPoisha <= 0) {
        throw new Error('Ledger amounts must be positive whole numbers.');
      }
      difference += direction === 'DEBIT' ? amountPoisha : -amountPoisha;
    }
    if (lines.length < 2 || difference !== 0) throw new Error('A ledger posting must balance.');
  }

  private async ensureWallets(manager: EntityManager, userIds: string[]): Promise<void> {
    await manager.query(
      `INSERT INTO wallets (user_id) SELECT unnest($1::varchar[])
       ON CONFLICT (user_id, currency) DO NOTHING`,
      [userIds],
    );
  }

  /** Always locks in ID order, so two payments cannot wait for each other. */
  private async lockWallets(
    manager: EntityManager,
    userIds: string[],
  ): Promise<Map<string, Wallet>> {
    const unique = [...new Set(userIds)].sort();
    if (unique.length === 0) return new Map();
    await this.ensureWallets(manager, unique);
    const wallets = await sql<Wallet>(
      manager,
      'SELECT * FROM wallets WHERE user_id = ANY($1::varchar[]) ORDER BY id FOR UPDATE',
      [unique],
    );
    return new Map(wallets.map((wallet) => [wallet.userId, wallet]));
  }
}
