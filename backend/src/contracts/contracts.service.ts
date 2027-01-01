import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager, In } from 'typeorm';

import { lockRow, sql, sqlOne, sqlPage, SqlParams } from '@/common/database/sql';
import { inTransaction } from '@/common/database/transaction';
import { CursorPage, CursorPageQueryDto } from '@/common/pagination/cursor-page';
import { Actor, isStaff, UserActor } from '@/common/types/actor.type';
import { addMs, DAY_MS, HOUR_MS } from '@/common/utils/dates';
import { EscrowService, Settlement } from '@/contracts/escrow.service';
import { calculateFee } from '@/contracts/fee';
import {
  ACTIVE_CONTRACT_STATUSES,
  assertMove,
  ContractStatus,
  EndReason,
  WORKING_STATUSES,
} from '@/contracts/states';
import { ClientProfile } from '@/database/entities/client-profile.entity';
import {
  CancellationRequest,
  Contract,
  ContractEvent,
  DeadlineExtension,
  Job,
  Submission,
} from '@/database/entities/marketplace.entities';
import { StudentProfile } from '@/database/entities/student-profile.entity';
import { Conversation } from '@/database/entities/trust.entities';
import { BidsService } from '@/jobs/bids.service';
import { JobsService } from '@/jobs/jobs.service';
import { DomainEvents } from '@/platform/domain-events.service';
import { IdempotencyService } from '@/platform/idempotency.service';
import { SettingsService } from '@/platform/settings.service';

export interface ContractView {
  id: string;
  clientId: string;
  studentId: string;
  status: ContractStatus;
  [field: string]: unknown;
}

const LIST_FIELDS = `
  c.id, c.job_id, c.bid_id, c.client_id, cp.organization_name AS client_name, c.student_id,
  su.full_name AS student_name, c.scope ->> 'title' AS title, c.amount_poisha, c.fee_percent,
  c.fee_poisha, c.amount_poisha - c.fee_poisha AS student_receives_poisha, c.status,
  c.deadline_at, c.funding_due_at, c.funded_at, c.review_due_at, c.end_reason, c.ended_at,
  c.created_at, e.status AS escrow_status,
  (SELECT cv.id FROM conversations cv WHERE cv.contract_id = c.id) AS conversation_id,
  (SELECT d.id FROM disputes d WHERE d.contract_id = c.id) AS dispute_id`;
const LIST_FROM = `contracts c JOIN escrows e ON e.contract_id = c.id
  JOIN client_profiles cp ON cp.user_id = c.client_id JOIN users su ON su.id = c.student_id`;

/** The agreement between a client and a student, from award to its end (SRS Appendix B.1.2). */
@Injectable()
export class ContractsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly jobsService: JobsService,
    private readonly bidsService: BidsService,
    private readonly escrowService: EscrowService,
    private readonly settingsService: SettingsService,
    private readonly idempotencyService: IdempotencyService,
    private readonly domainEvents: DomainEvents,
  ) {}

  // ---------------------------------------------------------------- reading

  async list(
    actor: UserActor,
    status: ContractStatus | undefined,
    page: CursorPageQueryDto,
  ): Promise<CursorPage<ContractView>> {
    const params = new SqlParams();
    const id = params.add(actor.id);
    const where = isStaff(actor)
      ? [`${id}::varchar IS NOT NULL`]
      : [`${id} IN (c.client_id, c.student_id)`];
    if (status) where.push(`c.status = ${params.add(status)}`);
    return sqlPage<ContractView>(
      this.dataSource,
      { fields: LIST_FIELDS, from: LIST_FROM, where, params, at: 'c.created_at', id: 'c.id' },
      page,
    );
  }

  /** Everything the contract workspace shows, including its full history. */
  async get(actor: UserActor, contractId: string): Promise<ContractView> {
    const contract = await sqlOne<ContractView>(
      this.dataSource,
      `SELECT ${LIST_FIELDS}, c.scope, c.delivery_days, c.portfolio_consent,
         (SELECT count(*) FROM revision_requests r JOIN submissions s ON s.id = r.submission_id
           WHERE s.contract_id = c.id) AS revisions_used
       FROM ${LIST_FROM} WHERE c.id = $1`,
      [contractId],
    );
    if (!contract) throw new NotFoundException('Contract not found.');
    this.assertVisible(actor, contract);
    const [extensions, cancellationRequests, history] = await Promise.all([
      this.dataSource.getRepository(DeadlineExtension).find({
        where: { contractId },
        order: { createdAt: 'ASC' },
      }),
      this.dataSource.getRepository(CancellationRequest).find({
        where: { contractId },
        order: { createdAt: 'ASC' },
      }),
      this.dataSource.getRepository(ContractEvent).find({
        where: { contractId },
        order: { createdAt: 'ASC', id: 'ASC' },
      }),
    ]);
    return { ...contract, extensions, cancellationRequests, history };
  }

  async getEscrow(actor: UserActor, contractId: string) {
    await this.requireVisible(actor, contractId);
    return sqlOne(
      this.dataSource,
      `SELECT id, contract_id, amount_poisha, released_poisha, refunded_poisha, fee_poisha, status,
              updated_at FROM escrows WHERE contract_id = $1`,
      [contractId],
    );
  }

  /** Returns the contract when the user is a party or staff; otherwise it does not exist. */
  async requireVisible(actor: UserActor, contractId: string): Promise<Contract> {
    const contract = await this.dataSource.getRepository(Contract).findOneBy({ id: contractId });
    if (!contract) throw new NotFoundException('Contract not found.');
    this.assertVisible(actor, contract);
    return contract;
  }

  // ---------------------------------------------------------------- award and funding

  /** Turns one bid into a contract and freezes its price, scope and delivery time (FR-16). */
  async award(actor: UserActor, jobId: string, bidId: string): Promise<ContractView> {
    const contractId = await inTransaction(this.dataSource, async (manager) => {
      const job = await this.jobsService.lockOwned(manager, jobId, actor);
      assertMove('job', job.status, 'AWARDED');
      if (job.hiddenAt) throw new ConflictException('This job is under review by a moderator.');
      const bid = await this.bidsService.award(manager, job, bidId);
      const settings = await this.settingsService.get(manager);
      const now = new Date();
      const contract = await manager.getRepository(Contract).save({
        jobId,
        bidId,
        clientId: job.clientId,
        studentId: bid.studentId,
        amountPoisha: bid.amountPoisha,
        feePercent: settings.platformFeePercent,
        feePoisha: calculateFee(bid.amountPoisha, settings.platformFeePercent),
        scope: {
          title: job.title,
          description: job.description as string,
          proposal: bid.proposal,
        },
        deliveryDays: bid.deliveryDays,
        deadlineAt: addMs(now, bid.deliveryDays * DAY_MS),
        fundingDueAt: addMs(now, settings.fundingWindowHours * HOUR_MS),
        status: 'AWAITING_ESCROW' as const,
      });
      await this.escrowService.open(manager, contract as Contract);
      await this.jobsService.move(manager, job, 'AWARDED');
      await manager.update(Conversation, { bidId }, { contractId: contract.id });
      await this.addEvent(manager, contract.id, actor, 'AWARDED');
      await this.notify(manager, contract as Contract, 'bid.awarded', [bid.studentId]);
      return contract.id;
    });
    this.domainEvents.signal('matching.changed', undefined);
    return this.get(actor, contractId);
  }

  /** Starts the work once the full amount is held (FR-19.5), and rejects the standby bids. */
  async fund(manager: EntityManager, contract: Contract, actor: Actor): Promise<void> {
    assertMove('contract', contract.status, 'IN_PROGRESS');
    await this.escrowService.fund(manager, contract, actor);
    const now = new Date();
    // The agreed delivery time starts when work may begin, so late funding never shortens it.
    const deadlineAt = addMs(now, contract.deliveryDays * DAY_MS);
    await this.move(manager, contract, 'IN_PROGRESS', { fundedAt: now, deadlineAt });
    const job = await lockRow(manager, Job, { id: contract.jobId }, 'Job');
    await this.bidsService.rejectLive(manager, job);
    await this.addEvent(manager, contract.id, actor, 'FUNDED', { deadlineAt });
    await this.notify(manager, contract, 'escrow.funded', [contract.studentId, contract.clientId]);
  }

  // ---------------------------------------------------------------- ending

  /** Cancels before funding, or cancels an overdue contract after the grace period. */
  async cancel(actor: UserActor, key: string, contractId: string): Promise<ContractView> {
    await this.idempotencyService.run(
      actor.id,
      key,
      `contract.cancel:${contractId}`,
      null,
      async (manager) => {
        const contract = await this.lockForParty(manager, actor, contractId);
        if (contract.status === 'AWAITING_ESCROW') {
          await this.cancelUnfunded(manager, contract, 'CANCELLED_BEFORE_FUNDING', actor);
          return;
        }
        if (actor.id !== contract.clientId) {
          throw new ConflictException(
            'A funded contract can only be cancelled by the client. You can withdraw instead.',
          );
        }
        if (contract.status !== 'OVERDUE') {
          throw new ConflictException(
            `This contract is ${contract.status}. Send a cancellation request, or raise a dispute.`,
          );
        }
        const { overdueGraceHours } = await this.settingsService.get(manager);
        const allowedFrom = addMs(contract.deadlineAt, overdueGraceHours * HOUR_MS);
        if (allowedFrom > new Date()) {
          throw new ConflictException(
            `You can cancel this overdue contract from ${allowedFrom.toISOString()}.`,
          );
        }
        await this.refund(manager, contract, 'MISSED_DEADLINE', actor);
      },
    );
    return this.get(actor, contractId);
  }

  /** The student leaves a funded contract; the client gets everything back (FR-51.4). */
  async withdraw(actor: UserActor, key: string, contractId: string): Promise<ContractView> {
    await this.idempotencyService.run(
      actor.id,
      key,
      `contract.withdraw:${contractId}`,
      null,
      async (manager) => {
        const contract = await this.lockForStudent(manager, actor, contractId);
        this.assertWorking(contract);
        await this.refund(manager, contract, 'STUDENT_WITHDREW', actor);
      },
    );
    return this.get(actor, contractId);
  }

  async requestCancellation(
    actor: UserActor,
    contractId: string,
    reason: string,
  ): Promise<ContractView> {
    await inTransaction(this.dataSource, async (manager) => {
      const contract = await this.lockForClient(manager, actor, contractId);
      this.assertWorking(contract);
      if (await manager.existsBy(CancellationRequest, { contractId, status: 'PENDING' })) {
        throw new ConflictException('The student has not answered your last request yet.');
      }
      await manager.insert(CancellationRequest, {
        contractId,
        requestedById: actor.id,
        reason,
        status: 'PENDING',
      });
      await this.addEvent(manager, contractId, actor, 'CANCELLATION_REQUESTED', { reason });
      await this.notify(manager, contract, 'cancellation.requested', [contract.studentId]);
    });
    return this.get(actor, contractId);
  }

  async answerCancellation(
    actor: UserActor,
    key: string,
    contractId: string,
    requestId: string,
    isAccepted: boolean,
  ): Promise<ContractView> {
    await this.idempotencyService.run(
      actor.id,
      key,
      `contract.answer-cancellation:${contractId}`,
      { requestId, isAccepted },
      async (manager) => {
        const contract = await this.lockForStudent(manager, actor, contractId);
        const request = await lockRow(
          manager,
          CancellationRequest,
          { id: requestId, contractId },
          'Cancellation request',
        );
        if (request.status !== 'PENDING') {
          throw new ConflictException(`This request was already ${request.status}.`);
        }
        this.assertWorking(contract);
        await manager.update(CancellationRequest, requestId, {
          status: isAccepted ? 'ACCEPTED' : 'DECLINED',
          answeredAt: new Date(),
        });
        if (isAccepted) {
          await this.refund(manager, contract, 'MUTUAL_CANCELLATION', actor);
          return;
        }
        await this.addEvent(manager, contractId, actor, 'CANCELLATION_DECLINED');
        await this.notify(manager, contract, 'cancellation.declined', [contract.clientId]);
      },
    );
    return this.get(actor, contractId);
  }

  /** Ends a contract that was never funded and reopens or expires its job (FR-16.6). */
  async cancelUnfunded(
    manager: EntityManager,
    contract: Contract,
    endReason: EndReason,
    actor: Actor,
  ): Promise<void> {
    await this.move(manager, contract, 'CANCELLED', { endReason, endedAt: new Date() });
    await manager.update(Conversation, { contractId: contract.id }, { contractId: null });
    const job = await lockRow(manager, Job, { id: contract.jobId }, 'Job');
    const isStillOpen = (job.deadlineAt as Date) > new Date();
    await this.jobsService.move(manager, job, isStillOpen ? 'OPEN' : 'EXPIRED');
    await this.bidsService.settleCancelledAward(
      manager,
      job,
      contract.bidId,
      actor.id === contract.studentId,
    );
    await this.addEvent(manager, contract.id, actor, 'CANCELLED', { endReason });
    await this.notify(manager, contract, 'contract.cancelled', this.others(contract, actor), {
      endReason,
    });
  }

  /** Pays the student and completes the contract (FR-26). */
  async complete(
    manager: EntityManager,
    contract: Contract,
    endReason: 'APPROVED' | 'AUTO_APPROVED',
    actor: Actor,
    portfolioConsent = false,
  ): Promise<void> {
    const settlement = { releasedPoisha: contract.amountPoisha, refundedPoisha: 0 };
    const trigger = endReason === 'APPROVED' ? 'CLIENT_APPROVED' : 'AUTO_APPROVAL';
    assertMove('contract', contract.status, 'COMPLETED');
    await this.escrowService.settle(manager, contract, settlement, actor, trigger);
    await this.finish(manager, contract, 'COMPLETED', endReason, actor, { portfolioConsent });
    await this.notify(manager, contract, 'work.approved', [contract.studentId]);
    await this.notify(manager, contract, 'payment.released', [contract.studentId]);
  }

  async holdForDispute(manager: EntityManager, contract: Contract, actor: Actor): Promise<void> {
    this.assertWorking(contract);
    await this.escrowService.hold(manager, contract, actor);
    await this.move(manager, contract, 'DISPUTED', { reviewDueAt: null });
    await this.addEvent(manager, contract.id, actor, 'DISPUTED');
  }

  async settleDispute(
    manager: EntityManager,
    contract: Contract,
    settlement: Settlement,
    actor: Actor,
  ): Promise<void> {
    const status: ContractStatus =
      settlement.refundedPoisha === 0
        ? 'COMPLETED'
        : settlement.releasedPoisha === 0
          ? 'REFUNDED'
          : 'PART_REFUNDED';
    assertMove('contract', contract.status, status);
    await this.escrowService.settle(manager, contract, settlement, actor, 'DISPUTE_RESOLVED');
    await this.finish(manager, contract, status, 'DISPUTE_RESOLVED', actor);
  }

  // ---------------------------------------------------------------- shared by other services

  async lockById(manager: EntityManager, contractId: string): Promise<Contract> {
    return lockRow(manager, Contract, { id: contractId }, 'Contract');
  }

  async lockActiveForUser(manager: EntityManager, userId: string): Promise<Contract[]> {
    return manager.find(Contract, {
      where: [
        { clientId: userId, status: In(ACTIVE_CONTRACT_STATUSES) },
        { studentId: userId, status: In(ACTIVE_CONTRACT_STATUSES) },
      ],
      order: { id: 'ASC' },
      lock: { mode: 'pessimistic_write' },
    });
  }

  async lockForParty(
    manager: EntityManager,
    actor: UserActor,
    contractId: string,
  ): Promise<Contract> {
    const contract = await this.lockById(manager, contractId);
    if (![contract.clientId, contract.studentId].includes(actor.id)) {
      throw new NotFoundException('Contract not found.');
    }
    return contract;
  }

  async lockForClient(manager: EntityManager, actor: UserActor, id: string): Promise<Contract> {
    const contract = await this.lockForParty(manager, actor, id);
    if (contract.clientId !== actor.id) {
      throw new ForbiddenException('Only the client of this contract can do this.');
    }
    return contract;
  }

  async lockForStudent(manager: EntityManager, actor: UserActor, id: string): Promise<Contract> {
    const contract = await this.lockForParty(manager, actor, id);
    if (contract.studentId !== actor.id) {
      throw new ForbiddenException('Only the student of this contract can do this.');
    }
    return contract;
  }

  /** The only way a contract changes state: every change is checked against the state table. */
  async move(
    manager: EntityManager,
    contract: Contract,
    to: ContractStatus,
    changes: Partial<Contract> = {},
  ): Promise<void> {
    assertMove('contract', contract.status, to);
    const { scope: _scope, ...columns } = changes;
    await manager.update(Contract, contract.id, { ...columns, status: to });
    Object.assign(contract, changes, { status: to });
  }

  async addEvent(
    manager: EntityManager,
    contractId: string,
    actor: Actor,
    type: string,
    data: Record<string, unknown> = {},
  ): Promise<void> {
    await manager.insert(ContractEvent, {
      contractId,
      actorId: actor.id,
      type,
      data: data as never,
    });
  }

  async notify(
    manager: EntityManager,
    contract: Contract,
    type: string,
    userIds: string[],
    data: Record<string, unknown> = {},
  ): Promise<void> {
    await this.domainEvents.publish(manager, type, userIds, {
      contractId: contract.id,
      jobTitle: contract.scope.title,
      ...data,
    });
  }

  assertWorking(contract: Contract): void {
    if (!WORKING_STATUSES.includes(contract.status)) {
      throw new ConflictException(
        `This contract is ${contract.status}. This action needs a funded contract in progress.`,
      );
    }
  }

  private async refund(
    manager: EntityManager,
    contract: Contract,
    endReason: EndReason,
    actor: Actor,
  ): Promise<void> {
    if (endReason === 'MISSED_DEADLINE' && (await this.hasSubmission(manager, contract.id))) {
      throw new ConflictException(
        'Work was submitted, so use a cancellation request or a dispute.',
      );
    }
    const settlement = { releasedPoisha: 0, refundedPoisha: contract.amountPoisha };
    assertMove('contract', contract.status, 'REFUNDED');
    await this.escrowService.settle(manager, contract, settlement, actor, endReason);
    await this.finish(manager, contract, 'REFUNDED', endReason, actor);
    await this.notify(manager, contract, 'contract.cancelled', this.others(contract, actor), {
      endReason,
    });
    await this.notify(manager, contract, 'payment.refunded', [contract.clientId]);
  }

  private async hasSubmission(manager: EntityManager, contractId: string): Promise<boolean> {
    return manager.existsBy(Submission, { contractId });
  }

  /** Common end of every funded contract. */
  private async finish(
    manager: EntityManager,
    contract: Contract,
    status: ContractStatus,
    endReason: EndReason,
    actor: Actor,
    changes: Partial<Contract> = {},
  ): Promise<void> {
    const now = new Date();
    await this.move(manager, contract, status, {
      ...changes,
      endReason,
      endedAt: now,
      reviewDueAt: null,
    });
    const pending = { contractId: contract.id, status: 'PENDING' as const };
    await manager.update(DeadlineExtension, pending, { status: 'REJECTED', answeredAt: now });
    await manager.update(CancellationRequest, pending, { status: 'DECLINED', answeredAt: now });

    const job = await lockRow(manager, Job, { id: contract.jobId }, 'Job');
    await this.jobsService.move(manager, job, 'CLOSED');
    await this.countOnProfiles(manager, contract, status, endReason);
    await this.addEvent(manager, contract.id, actor, status, { endReason });
    if (endReason !== 'MUTUAL_CANCELLATION') {
      await this.notify(manager, contract, 'review.invitation', [
        contract.clientId,
        contract.studentId,
      ]);
    }
  }

  private async countOnProfiles(
    manager: EntityManager,
    contract: Contract,
    status: ContractStatus,
    endReason: EndReason,
  ): Promise<void> {
    const student = { userId: contract.studentId };
    if (status === 'COMPLETED') {
      await manager.increment(StudentProfile, student, 'completedContractCount', 1);
      await manager.increment(
        ClientProfile,
        { userId: contract.clientId },
        'completedContractCount',
        1,
      );
    }
    if (endReason === 'STUDENT_WITHDREW') {
      await manager.increment(StudentProfile, student, 'withdrawnContractCount', 1);
    }
    if (endReason === 'MISSED_DEADLINE') {
      await manager.increment(StudentProfile, student, 'missedDeadlineCount', 1);
    }
  }

  private others(contract: Contract, actor: Actor): string[] {
    return [contract.clientId, contract.studentId].filter((id) => id !== actor.id);
  }

  private assertVisible(
    actor: UserActor,
    contract: Pick<Contract, 'clientId' | 'studentId'>,
  ): void {
    if (![contract.clientId, contract.studentId].includes(actor.id) && !isStaff(actor)) {
      throw new NotFoundException('Contract not found.');
    }
  }

  /** Contract IDs that match a condition, for scheduled work. */
  async findIds(condition: string, parameters: unknown[] = []): Promise<string[]> {
    const rows = await sql<{ id: string }>(
      this.dataSource,
      `SELECT c.id FROM contracts c WHERE ${condition} ORDER BY c.id LIMIT 200`,
      parameters,
    );
    return rows.map((row) => row.id);
  }
}
