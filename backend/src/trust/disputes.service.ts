import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';

import { lockRow, sql, sqlOne, sqlPage, SqlParams } from '@/common/database/sql';
import { inTransaction } from '@/common/database/transaction';
import { Role } from '@/common/enums/role.enum';
import { CursorPage, CursorPageQueryDto } from '@/common/pagination/cursor-page';
import { isStaff, SYSTEM_ACTOR, UserActor } from '@/common/types/actor.type';
import { addMs, DAY_MS } from '@/common/utils/dates';
import { ContractsService } from '@/contracts/contracts.service';
import { Settlement } from '@/contracts/escrow.service';
import { Contract } from '@/database/entities/marketplace.entities';
import {
  Dispute,
  DisputeMessage,
  DisputeOutcome,
  DisputeReason,
} from '@/database/entities/trust.entities';
import {
  EVIDENCE_LIMITS,
  FilesService,
  StoredContent,
  UploadedContent,
} from '@/files/files.service';
import { AuditService } from '@/platform/audit.service';
import { DomainEvents } from '@/platform/domain-events.service';
import { IdempotencyService } from '@/platform/idempotency.service';
import { SettingsService } from '@/platform/settings.service';

const RESOLUTION_DAYS = 7;

export interface DisputeView {
  id: string;
  contractId: string;
  clientId: string;
  studentId: string;
  status: Dispute['status'];
  [field: string]: unknown;
}

export interface Resolution {
  outcome: DisputeOutcome;
  releasedAmountPoisha?: number;
  refundedAmountPoisha?: number;
  workOwner?: 'CLIENT' | 'STUDENT';
  rationale: string;
}

const VIEW_FIELDS = `
  d.id, d.contract_id, c.scope ->> 'title' AS title, c.client_id, cp.organization_name AS client_name,
  c.student_id, su.full_name AS student_name, c.amount_poisha, d.raised_by_id,
  (d.raised_by_id IS NULL) AS raised_by_system, d.reason, d.statement, d.status, d.response_due_at,
  d.responded_at, d.escalated_at, d.outcome, d.released_poisha, d.refunded_poisha, d.work_owner,
  d.rationale, d.resolved_at, d.created_at`;
const VIEW_FROM = `disputes d JOIN contracts c ON c.id = d.contract_id
  JOIN client_profiles cp ON cp.user_id = c.client_id JOIN users su ON su.id = c.student_id`;

@Injectable()
export class DisputesService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly contractsService: ContractsService,
    private readonly filesService: FilesService,
    private readonly settingsService: SettingsService,
    private readonly idempotencyService: IdempotencyService,
    private readonly auditService: AuditService,
    private readonly domainEvents: DomainEvents,
  ) {}

  /** Holds the escrow and opens the case (FR-28). */
  async raise(
    actor: UserActor,
    contractId: string,
    input: { reason: DisputeReason; statement: string },
    files: UploadedContent[],
  ) {
    const id = await this.filesService.withUploads(files, EVIDENCE_LIMITS, (stored) =>
      inTransaction(this.dataSource, async (manager) => {
        const contract = await this.contractsService.lockForParty(manager, actor, contractId);
        await this.contractsService.holdForDispute(manager, contract, actor);
        const dispute = await this.open(manager, contract, { ...input, raisedById: actor.id });
        await this.addMessages(manager, dispute.id, actor.id, null, stored);
        return dispute.id;
      }),
    );
    return this.get(actor, id);
  }

  /** Opens a case when a party to a funded contract is suspended (FR-37.3). */
  async raiseForSuspension(manager: EntityManager, contract: Contract): Promise<void> {
    await this.contractsService.holdForDispute(manager, contract, SYSTEM_ACTOR);
    await this.open(manager, contract, {
      reason: 'ACCOUNT_SUSPENDED',
      statement: 'Opened automatically because an account of this contract was suspended.',
      raisedById: null,
    });
  }

  async list(
    filter: { status?: Dispute['status'] },
    page: CursorPageQueryDto,
  ): Promise<CursorPage<DisputeView>> {
    const params = new SqlParams();
    const where = [
      filter.status ? `d.status = ${params.add(filter.status)}` : "d.status <> 'RESOLVED'",
    ];
    return sqlPage<DisputeView>(
      this.dataSource,
      {
        fields: `${VIEW_FIELDS}, (d.status <> 'RESOLVED'
          AND d.created_at <= now() - make_interval(days => ${RESOLUTION_DAYS})) AS is_overdue`,
        from: VIEW_FROM,
        where,
        params,
        at: 'd.created_at',
        id: 'd.id',
        order: 'ASC',
      },
      page,
    );
  }

  async get(actor: UserActor, disputeId: string) {
    const dispute = await this.getVisible(actor, disputeId);
    const messages = await sql(
      this.dataSource,
      `SELECT m.id, m.sender_id, u.full_name AS sender_name, u.role AS sender_role, m.body,
              m.created_at, CASE WHEN f.id IS NOT NULL THEN jsonb_build_object('fileId', f.id,
                'name', f.original_name, 'sizeBytes', f.size_bytes) END AS file
       FROM dispute_messages m JOIN users u ON u.id = m.sender_id
       LEFT JOIN files f ON f.id = m.file_id
       WHERE m.dispute_id = $1 ORDER BY m.created_at, m.id`,
      [disputeId],
    );
    return {
      ...dispute,
      messages,
      notice: "An administrator's decision is final and cannot be appealed.",
    };
  }

  /** The first answer of the other party makes the case ready for a decision (FR-28.7). */
  async addMessage(actor: UserActor, disputeId: string, body: string, files: UploadedContent[]) {
    const { clientId, studentId } = await this.getVisible(actor, disputeId);
    await this.filesService.withUploads(files, EVIDENCE_LIMITS, (stored) =>
      inTransaction(this.dataSource, async (manager) => {
        const dispute = await lockRow(manager, Dispute, { id: disputeId }, 'Dispute');
        if (dispute.status === 'RESOLVED') {
          throw new ConflictException('This dispute is resolved and closed to new messages.');
        }
        await this.addMessages(manager, disputeId, actor.id, body, stored);
        const isResponse =
          dispute.status === 'OPEN' && !isStaff(actor) && actor.id !== dispute.raisedById;
        if (isResponse) {
          await manager.update(Dispute, disputeId, { respondedAt: new Date() });
          await this.makeReady(manager, dispute);
        }
        const contract = await manager.findOneByOrFail(Contract, { id: dispute.contractId });
        await this.contractsService.notify(
          manager,
          contract,
          'dispute.message',
          [clientId, studentId].filter((id) => id !== actor.id),
          { disputeId },
        );
      }),
    );
    return this.get(actor, disputeId);
  }

  /** Pays out the held money as decided. The decision is final (FR-28.3 to 28.8). */
  async resolve(actor: UserActor, key: string, disputeId: string, resolution: Resolution) {
    const { contractId } = await this.getVisible(actor, disputeId);
    await this.idempotencyService.run(
      actor.id,
      key,
      `dispute.resolve:${disputeId}`,
      resolution,
      async (manager) => {
        const contract = await this.contractsService.lockById(manager, contractId);
        const dispute = await lockRow(manager, Dispute, { id: disputeId }, 'Dispute');
        if (dispute.status === 'RESOLVED') {
          throw new ConflictException('This dispute is already resolved.');
        }
        if (dispute.status === 'OPEN' && dispute.responseDueAt > new Date()) {
          throw new ConflictException(
            `The other party can still respond until ${dispute.responseDueAt.toISOString()}.`,
          );
        }
        const settlement = settlementFor(contract.amountPoisha, resolution);
        const { outcome, rationale } = resolution;
        const workOwner =
          outcome === 'SPLIT'
            ? (resolution.workOwner as 'CLIENT' | 'STUDENT')
            : outcome === 'RELEASE_FULL'
              ? 'CLIENT'
              : 'STUDENT';
        await this.contractsService.settleDispute(manager, contract, settlement, actor);
        await manager.update(Dispute, disputeId, {
          status: 'RESOLVED',
          outcome,
          ...settlement,
          workOwner,
          rationale,
          resolvedById: actor.id,
          resolvedAt: new Date(),
        });
        await this.auditService.record(manager, actor, {
          action: 'DISPUTE_RESOLVED',
          entityType: 'dispute',
          entityId: disputeId,
          before: { status: dispute.status },
          after: { status: 'RESOLVED', outcome, ...settlement, workOwner, rationale },
        });
        await this.contractsService.notify(
          manager,
          contract,
          'dispute.resolved',
          [contract.clientId, contract.studentId],
          { disputeId, outcome },
        );
      },
    );
    return this.get(actor, disputeId);
  }

  /** Makes a case ready for a decision when the time to respond is over. */
  async closeResponseWindows(): Promise<number> {
    return this.forEachDue("status = 'OPEN' AND response_due_at <= now()", (manager, dispute) =>
      dispute.status === 'OPEN' ? this.makeReady(manager, dispute) : Promise.resolve(),
    );
  }

  /** Alerts administrators once when a case passes its seven-day target (FR-28.5). */
  async escalateOverdue(): Promise<number> {
    return this.forEachDue(
      `status <> 'RESOLVED' AND escalated_at IS NULL
       AND created_at <= now() - make_interval(days => ${RESOLUTION_DAYS})`,
      async (manager, dispute) => {
        if (dispute.status === 'RESOLVED' || dispute.escalatedAt) return;
        await manager.update(Dispute, dispute.id, { escalatedAt: new Date() });
        await this.notifyStaff(manager, 'dispute.escalated', dispute.id, [Role.ADMIN]);
      },
    );
  }

  private async open(
    manager: EntityManager,
    contract: Contract,
    input: { reason: DisputeReason; statement: string; raisedById: string | null },
  ): Promise<Dispute> {
    const { disputeResponseDays } = await this.settingsService.get(manager);
    const dispute = await manager.getRepository(Dispute).save({
      ...input,
      contractId: contract.id,
      responseDueAt: addMs(new Date(), disputeResponseDays * DAY_MS),
    });
    await this.contractsService.notify(
      manager,
      contract,
      'dispute.raised',
      [contract.clientId, contract.studentId].filter((id) => id !== input.raisedById),
      { disputeId: dispute.id },
    );
    return dispute;
  }

  private async makeReady(manager: EntityManager, dispute: Dispute): Promise<void> {
    await manager.update(Dispute, dispute.id, { status: 'AWAITING_DECISION' });
    await this.notifyStaff(manager, 'dispute.ready', dispute.id, [Role.ADMIN]);
  }

  private async notifyStaff(
    manager: EntityManager,
    type: string,
    disputeId: string,
    roles: Role[],
  ): Promise<void> {
    const staff = await sql<{ id: string }>(
      manager,
      "SELECT id FROM users WHERE role = ANY($1::varchar[]) AND status = 'ACTIVE'",
      [roles],
    );
    await this.domainEvents.publish(
      manager,
      type,
      staff.map((user) => user.id),
      { disputeId },
    );
  }

  /** Each file becomes its own entry, so all evidence appears in the thread in order. */
  private async addMessages(
    manager: EntityManager,
    disputeId: string,
    senderId: string,
    body: string | null,
    files: StoredContent[],
  ): Promise<void> {
    if (body) await manager.insert(DisputeMessage, { disputeId, senderId, body });
    for (const content of files) {
      const file = await this.filesService.record(manager, senderId, content);
      await manager.insert(DisputeMessage, {
        disputeId,
        senderId,
        body: content.originalName,
        fileId: file.id,
      });
    }
  }

  private async forEachDue(
    condition: string,
    work: (manager: EntityManager, dispute: Dispute) => Promise<void>,
  ): Promise<number> {
    const due = await sql<{ id: string }>(
      this.dataSource,
      `SELECT id FROM disputes WHERE ${condition} ORDER BY id LIMIT 200`,
    );
    for (const { id } of due) {
      await inTransaction(this.dataSource, async (manager) =>
        work(manager, await lockRow(manager, Dispute, { id }, 'Dispute')),
      );
    }
    return due.length;
  }

  private async getVisible(actor: UserActor, disputeId: string): Promise<DisputeView> {
    const dispute = await sqlOne<DisputeView>(
      this.dataSource,
      `SELECT ${VIEW_FIELDS} FROM ${VIEW_FROM} WHERE d.id = $1`,
      [disputeId],
    );
    if (
      !dispute ||
      (![dispute.clientId, dispute.studentId].includes(actor.id) && !isStaff(actor))
    ) {
      throw new NotFoundException('Dispute not found.');
    }
    return dispute;
  }
}

/** Turns a decision into exact amounts that always cover the whole escrow. */
export function settlementFor(amountPoisha: number, resolution: Resolution): Settlement {
  const { outcome, releasedAmountPoisha, refundedAmountPoisha, workOwner } = resolution;
  if (outcome === 'SPLIT') {
    if (!releasedAmountPoisha || !refundedAmountPoisha || !workOwner) {
      throw new BadRequestException(
        'A split needs both amounts above zero, and workOwner to state who owns the work.',
      );
    }
    if (releasedAmountPoisha + refundedAmountPoisha !== amountPoisha) {
      throw new BadRequestException(`The two amounts must add up to ${amountPoisha} poisha.`);
    }
    return { releasedPoisha: releasedAmountPoisha, refundedPoisha: refundedAmountPoisha };
  }
  const releasedPoisha = outcome === 'RELEASE_FULL' ? amountPoisha : 0;
  const refundedPoisha = amountPoisha - releasedPoisha;
  if (
    (releasedAmountPoisha ?? releasedPoisha) !== releasedPoisha ||
    (refundedAmountPoisha ?? refundedPoisha) !== refundedPoisha
  ) {
    throw new BadRequestException('The amounts do not match the chosen outcome.');
  }
  return { releasedPoisha, refundedPoisha };
}
