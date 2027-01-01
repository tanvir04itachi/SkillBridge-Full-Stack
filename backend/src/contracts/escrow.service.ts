import { Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';

import { lockRow } from '@/common/database/sql';
import { Actor } from '@/common/types/actor.type';
import { calculateFee } from '@/contracts/fee';
import { assertMove, EscrowStatus } from '@/contracts/states';
import { Contract } from '@/database/entities/marketplace.entities';
import { Escrow } from '@/database/entities/money.entities';
import { AuditService } from '@/platform/audit.service';
import { available, LedgerService, line, locked, system } from '@/wallet/ledger.service';

export interface Settlement {
  releasedPoisha: number;
  refundedPoisha: number;
}

/** Money held for one contract. Every change writes the ledger, the escrow and an audit record. */
@Injectable()
export class EscrowService {
  constructor(
    private readonly ledgerService: LedgerService,
    private readonly auditService: AuditService,
  ) {}

  async open(manager: EntityManager, contract: Contract): Promise<void> {
    await manager.insert(Escrow, {
      contractId: contract.id,
      amountPoisha: contract.amountPoisha,
    });
  }

  /** Moves the full amount from the client's available balance to the locked balance. */
  async fund(manager: EntityManager, contract: Contract, actor: Actor): Promise<void> {
    const escrow = await this.lock(manager, contract.id);
    assertMove('escrow', escrow.status, 'FUNDED');
    await this.ledgerService.post(manager, {
      type: 'ESCROW_FUNDED',
      key: `escrow-fund:${contract.id}`,
      contractId: contract.id,
      actor,
      lines: [
        ...line('DEBIT', available(contract.clientId), escrow.amountPoisha),
        ...line('CREDIT', locked(contract.clientId), escrow.amountPoisha),
      ],
    });
    await this.save(manager, escrow, 'FUNDED', {}, actor, 'CLIENT_FUNDED');
  }

  /** Blocks release and refund while a dispute is open. */
  async hold(manager: EntityManager, contract: Contract, actor: Actor): Promise<void> {
    const escrow = await this.lock(manager, contract.id);
    await this.save(manager, escrow, 'HELD', {}, actor, 'DISPUTE_OPENED');
  }

  /**
   * Ends the escrow. The released part goes to the student less the fee, and the rest returns
   * to the client. No fee is charged on refunded money.
   */
  async settle(
    manager: EntityManager,
    contract: Contract,
    { releasedPoisha, refundedPoisha }: Settlement,
    actor: Actor,
    trigger: string,
  ): Promise<void> {
    const escrow = await this.lock(manager, contract.id);
    if (releasedPoisha + refundedPoisha !== escrow.amountPoisha) {
      throw new Error('A settlement must cover the whole escrow.');
    }
    const status: EscrowStatus =
      refundedPoisha === 0 ? 'RELEASED' : releasedPoisha === 0 ? 'REFUNDED' : 'PARTIALLY_REFUNDED';
    assertMove('escrow', escrow.status, status);

    const feePoisha = calculateFee(releasedPoisha, contract.feePercent);
    await this.ledgerService.post(manager, {
      type: `ESCROW_${status}`,
      key: `escrow-settle:${contract.id}`,
      contractId: contract.id,
      actor,
      lines: [
        ...line('DEBIT', locked(contract.clientId), escrow.amountPoisha),
        ...line('CREDIT', available(contract.studentId), releasedPoisha - feePoisha),
        ...line('CREDIT', system('PLATFORM_REVENUE'), feePoisha),
        ...line('CREDIT', available(contract.clientId), refundedPoisha),
      ],
    });
    const amounts = { releasedPoisha, refundedPoisha, feePoisha };
    await this.save(manager, escrow, status, amounts, actor, trigger);
  }

  private async lock(manager: EntityManager, contractId: string): Promise<Escrow> {
    return lockRow(manager, Escrow, { contractId }, 'Escrow');
  }

  private async save(
    manager: EntityManager,
    escrow: Escrow,
    status: EscrowStatus,
    amounts: Partial<Settlement & { feePoisha: number }>,
    actor: Actor,
    trigger: string,
  ): Promise<void> {
    assertMove('escrow', escrow.status, status);
    await manager.update(Escrow, escrow.id, { status, ...amounts, updatedAt: new Date() });
    await this.auditService.record(manager, actor, {
      action: `ESCROW_${status}`,
      entityType: 'escrow',
      entityId: escrow.id,
      before: { status: escrow.status },
      after: { status, trigger, contractId: escrow.contractId, ...amounts },
    });
  }
}
