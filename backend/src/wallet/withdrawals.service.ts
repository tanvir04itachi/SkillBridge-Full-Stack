import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';

import { lockRow, sqlPage, SqlParams } from '@/common/database/sql';
import { inTransaction } from '@/common/database/transaction';
import { Role } from '@/common/enums/role.enum';
import { CursorPage, CursorPageQueryDto } from '@/common/pagination/cursor-page';
import { UserActor } from '@/common/types/actor.type';
import { Payout, PayoutAccount, PayoutStatus } from '@/database/entities/money.entities';
import { AuditService } from '@/platform/audit.service';
import { CryptoService } from '@/platform/crypto.service';
import { DomainEvents } from '@/platform/domain-events.service';
import { IdempotencyService } from '@/platform/idempotency.service';
import { SettingsService } from '@/platform/settings.service';
import { available, LedgerService, line, locked, system } from '@/wallet/ledger.service';

export interface WithdrawalInput {
  amountPoisha: number;
  provider: string;
  accountNumber: string;
}

/** Simulated withdrawals (FR-22). The money is reserved as soon as it is requested. */
@Injectable()
export class WithdrawalsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly ledgerService: LedgerService,
    private readonly idempotencyService: IdempotencyService,
    private readonly settingsService: SettingsService,
    private readonly cryptoService: CryptoService,
    private readonly auditService: AuditService,
    private readonly domainEvents: DomainEvents,
  ) {}

  async request(actor: UserActor, key: string, input: WithdrawalInput) {
    const { amountPoisha, provider, accountNumber } = input;
    return this.idempotencyService.run(
      actor.id,
      key,
      'withdrawal.request',
      input,
      async (manager) => {
        const { minWithdrawalPoisha } = await this.settingsService.get(manager);
        if (amountPoisha < minWithdrawalPoisha) {
          throw new BadRequestException(
            `The minimum withdrawal is BDT ${minWithdrawalPoisha / 100}.`,
          );
        }
        const lastFour = accountNumber.slice(-4);
        const account = await manager.getRepository(PayoutAccount).save({
          userId: actor.id,
          provider,
          accountEncrypted: this.cryptoService.encrypt(accountNumber, this.context(actor.id)),
          lastFour,
        });
        const payout = await manager.getRepository(Payout).save({
          userId: actor.id,
          payoutAccountId: account.id,
          amountPoisha,
          status: 'PENDING' as const,
        });
        await this.ledgerService.post(manager, {
          type: 'WITHDRAWAL_REQUESTED',
          key: `withdrawal-request:${payout.id}`,
          actor,
          lines: [
            ...line('DEBIT', available(actor.id), amountPoisha),
            ...line('CREDIT', locked(actor.id), amountPoisha),
          ],
        });
        return {
          id: payout.id,
          amountPoisha,
          provider,
          account: mask(lastFour),
          status: payout.status,
          createdAt: payout.createdAt,
        };
      },
    );
  }

  /** Users see their own withdrawals; administrators see everyone's. */
  async list(
    actor: UserActor,
    status: PayoutStatus | undefined,
    page: CursorPageQueryDto,
  ): Promise<CursorPage<unknown>> {
    const isAdmin = actor.role === Role.ADMIN;
    const params = new SqlParams();
    const where = isAdmin ? [] : [`p.user_id = ${params.add(actor.id)}`];
    if (status) where.push(`p.status = ${params.add(status)}`);
    return sqlPage(
      this.dataSource,
      {
        fields: `p.id, p.user_id, u.full_name AS user_name, p.amount_poisha, a.provider,
                 '•••• ' || a.last_four AS account, p.status, p.rejection_reason, p.reviewed_at,
                 p.created_at`,
        from: `payouts p JOIN payout_accounts a ON a.id = p.payout_account_id
               JOIN users u ON u.id = p.user_id`,
        where,
        params,
        at: 'p.created_at',
        id: 'p.id',
        order: isAdmin ? 'ASC' : 'DESC',
      },
      page,
    );
  }

  /** Shows the full account number while a withdrawal is processed, and records who looked. */
  async revealAccount(actor: UserActor, payoutId: string) {
    return inTransaction(this.dataSource, async (manager) => {
      const payout = await lockRow(manager, Payout, { id: payoutId }, 'Withdrawal');
      if (payout.status !== 'PENDING') {
        throw new ConflictException('The account is shown only while a withdrawal is pending.');
      }
      const account = await manager.findOneByOrFail(PayoutAccount, { id: payout.payoutAccountId });
      if (!account.accountEncrypted) throw new NotFoundException('The account was deleted.');
      await this.auditService.record(manager, actor, {
        action: 'PAYOUT_ACCOUNT_VIEWED',
        entityType: 'payout',
        entityId: payoutId,
      });
      return {
        provider: account.provider,
        accountNumber: this.cryptoService.decrypt(
          account.accountEncrypted,
          this.context(payout.userId),
        ),
      };
    });
  }

  async approve(actor: UserActor, key: string, payoutId: string) {
    return this.decide(actor, key, payoutId, null);
  }

  async reject(actor: UserActor, key: string, payoutId: string, reason: string) {
    return this.decide(actor, key, payoutId, reason);
  }

  private async decide(actor: UserActor, key: string, payoutId: string, reason: string | null) {
    const status: PayoutStatus = reason === null ? 'APPROVED' : 'REJECTED';
    return this.idempotencyService.run(
      actor.id,
      key,
      `withdrawal.${status}:${payoutId}`,
      { reason },
      async (manager) => {
        const payout = await lockRow(manager, Payout, { id: payoutId }, 'Withdrawal');
        if (payout.status !== 'PENDING') {
          throw new ConflictException(`This withdrawal is already ${payout.status}.`);
        }
        const { userId, amountPoisha } = payout;
        await this.ledgerService.post(manager, {
          type: `WITHDRAWAL_${status}`,
          key: `withdrawal-decision:${payoutId}`,
          actor,
          lines: [
            ...line('DEBIT', locked(userId), amountPoisha),
            ...line(
              'CREDIT',
              reason === null ? system('GATEWAY_CLEARING') : available(userId),
              amountPoisha,
            ),
          ],
        });
        await manager.update(Payout, payoutId, {
          status,
          rejectionReason: reason,
          reviewedById: actor.id,
          reviewedAt: new Date(),
        });
        await this.auditService.record(manager, actor, {
          action: `WITHDRAWAL_${status}`,
          entityType: 'payout',
          entityId: payoutId,
          before: { status: 'PENDING' },
          after: { status, amountPoisha, reason },
        });
        await this.domainEvents.publish(
          manager,
          reason === null ? 'withdrawal.approved' : 'withdrawal.rejected',
          [userId],
          { withdrawalId: payoutId, amountPoisha, reason },
        );
        return { id: payoutId, status };
      },
    );
  }

  private context(userId: string): string {
    return `payout:${userId}`;
  }
}

const mask = (lastFour: string): string => `•••• ${lastFour}`;
