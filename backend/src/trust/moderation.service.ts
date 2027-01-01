import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';

import { AccountsService } from '@/accounts/accounts.service';
import { lockRow, sqlOne, sqlPage, SqlParams } from '@/common/database/sql';
import { inTransaction } from '@/common/database/transaction';
import { CursorPage, CursorPageQueryDto } from '@/common/pagination/cursor-page';
import { UserActor } from '@/common/types/actor.type';
import { isDuplicateError } from '@/common/utils/database-errors';
import { ClientProfile } from '@/database/entities/client-profile.entity';
import { Job } from '@/database/entities/marketplace.entities';
import { StudentProfile } from '@/database/entities/student-profile.entity';
import {
  ContentReport,
  Message,
  ReportReason,
  ReportTarget,
} from '@/database/entities/trust.entities';
import { JobsService } from '@/jobs/jobs.service';
import { AuditService } from '@/platform/audit.service';
import { DomainEvents } from '@/platform/domain-events.service';
import { ReviewsService } from '@/trust/reviews.service';

/** Finds the owner of something the reporter ($2) is able to see. */
const OWNER_SQL: Record<ReportTarget, string> = {
  JOB: `SELECT client_id AS owner_id FROM jobs
    WHERE id = $1 AND published_at IS NOT NULL AND $2::varchar IS NOT NULL`,
  MESSAGE: `SELECT m.sender_id AS owner_id FROM messages m
    JOIN conversation_participants p ON p.conversation_id = m.conversation_id AND p.user_id = $2
    WHERE m.id = $1`,
  PROFILE: `SELECT id AS owner_id FROM users WHERE id = $1 AND role IN ('STUDENT', 'CLIENT')
    AND deleted_at IS NULL AND $2::varchar IS NOT NULL`,
  REVIEW: `SELECT reviewer_id AS owner_id FROM reviews
    WHERE id = $1 AND published_at IS NOT NULL AND $2::varchar IS NOT NULL`,
};

const CONTENT_SQL = `CASE r.target_type
  WHEN 'JOB' THEN (SELECT concat_ws(E'\\n\\n', j.title, j.description) FROM jobs j
    WHERE j.id = r.target_id)
  WHEN 'MESSAGE' THEN (SELECT m.body FROM messages m WHERE m.id = r.target_id)
  WHEN 'REVIEW' THEN (SELECT rv.comment FROM reviews rv WHERE rv.id = r.target_id)
  ELSE (SELECT concat_ws(E'\\n\\n', u.full_name, sp.biography, sp.portfolio_url,
      cp.organization_name, cp.biography, cp.website)
    FROM users u LEFT JOIN student_profiles sp ON sp.user_id = u.id
    LEFT JOIN client_profiles cp ON cp.user_id = u.id WHERE u.id = r.target_id)
  END`;

export interface ReportInput {
  targetType: ReportTarget;
  targetId: string;
  reason: ReportReason;
  details?: string;
}

export interface ReportDecision {
  decision: 'UPHELD' | 'DISMISSED';
  action: 'NONE' | 'WARN' | 'SUSPEND';
  reason: string;
}

/** Reports about content, and what staff decide about them (FR-29, FR-38). */
@Injectable()
export class ModerationService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly accountsService: AccountsService,
    private readonly jobsService: JobsService,
    private readonly reviewsService: ReviewsService,
    private readonly auditService: AuditService,
    private readonly domainEvents: DomainEvents,
  ) {}

  async report(actor: UserActor, input: ReportInput): Promise<{ id: string; status: string }> {
    const { targetType, targetId } = input;
    const target = await sqlOne<{ ownerId: string }>(this.dataSource, OWNER_SQL[targetType], [
      targetId,
      actor.id,
    ]);
    if (!target) throw new NotFoundException('The reported content was not found.');
    if (target.ownerId === actor.id) {
      throw new BadRequestException('You cannot report your own content.');
    }
    try {
      const report = await this.dataSource.getRepository(ContentReport).save({
        ...input,
        details: input.details ?? null,
        reporterId: actor.id,
        ownerId: target.ownerId,
      });
      return { id: report.id, status: 'OPEN' };
    } catch (error) {
      if (isDuplicateError(error)) {
        throw new ConflictException('You already reported this. A moderator will check it.');
      }
      throw error;
    }
  }

  async list(
    filter: { status?: ContentReport['status']; targetType?: ReportTarget },
    page: CursorPageQueryDto,
  ): Promise<CursorPage<unknown>> {
    const params = new SqlParams();
    const where = [
      filter.status ? `r.status = ${params.add(filter.status)}` : "r.status IN ('OPEN', 'HIDDEN')",
    ];
    if (filter.targetType) where.push(`r.target_type = ${params.add(filter.targetType)}`);
    return sqlPage(
      this.dataSource,
      {
        fields: `r.id, r.reporter_id, (r.reporter_id IS NULL) AS is_automatic, r.target_type,
                 r.target_id, ${CONTENT_SQL} AS content, r.owner_id, o.full_name AS owner_name,
                 r.reason, r.details, r.status, r.resolution, r.resolved_by_id, r.resolved_at,
                 r.created_at`,
        from: 'content_reports r JOIN users o ON o.id = r.owner_id',
        where,
        params,
        at: 'r.created_at',
        id: 'r.id',
        order: 'ASC',
      },
      page,
    );
  }

  /** Hides the content while staff decide. */
  async hide(actor: UserActor, reportId: string): Promise<void> {
    await inTransaction(this.dataSource, async (manager) => {
      const report = await lockRow(manager, ContentReport, { id: reportId }, 'Report');
      if (report.status !== 'OPEN') {
        throw new ConflictException(`This report is already ${report.status}.`);
      }
      await this.setHidden(manager, report, new Date());
      await manager.update(ContentReport, reportId, { status: 'HIDDEN' });
      await this.audit(manager, actor, 'CONTENT_HIDDEN', report, { status: 'HIDDEN' });
    });
    this.domainEvents.signal('matching.changed', undefined);
  }

  /** Removes or restores the content, and warns or suspends its owner when chosen. */
  async resolve(actor: UserActor, reportId: string, input: ReportDecision): Promise<void> {
    const { decision, action, reason } = input;
    if (decision === 'DISMISSED' && action !== 'NONE') {
      throw new BadRequestException('A dismissed report cannot lead to a warning or suspension.');
    }
    let suspendedId: string | null = null;
    await inTransaction(this.dataSource, async (manager) => {
      suspendedId = null;
      const report = await lockRow(manager, ContentReport, { id: reportId }, 'Report');
      if (!['OPEN', 'HIDDEN'].includes(report.status)) {
        throw new ConflictException(`This report was already ${report.status}.`);
      }
      const isUpheld = decision === 'UPHELD';
      if (report.reason === 'PROHIBITED_CONTENT') {
        await this.jobsService.finishScreening(manager, report.targetId, !isUpheld, reason);
      } else {
        await this.applyToContent(manager, report, isUpheld, reason);
      }
      await manager.update(ContentReport, reportId, {
        status: decision,
        resolution: reason,
        resolvedById: actor.id,
        resolvedAt: new Date(),
      });
      await this.audit(manager, actor, `REPORT_${decision}`, report, input);
      if (action === 'WARN') {
        await this.domainEvents.publish(manager, 'account.warned', [report.ownerId], { reason });
      }
      if (action === 'SUSPEND') {
        await this.accountsService.suspendIn(manager, actor, report.ownerId, reason);
        suspendedId = report.ownerId;
      }
    });
    if (suspendedId) this.accountsService.announceClosed(suspendedId);
    this.domainEvents.signal('matching.changed', undefined);
  }

  private async applyToContent(
    manager: EntityManager,
    report: ContentReport,
    isUpheld: boolean,
    reason: string,
  ): Promise<void> {
    if (isUpheld) {
      await this.setHidden(manager, report, new Date());
      await this.domainEvents.publish(manager, 'content.removed', [report.ownerId], {
        reason,
        targetType: report.targetType,
        targetId: report.targetId,
      });
      return;
    }
    if (report.status !== 'HIDDEN') return;
    // Content stays hidden while another report about it hides it or was upheld.
    const other = await sqlOne(
      manager,
      `SELECT 1 AS found FROM content_reports WHERE target_type = $1 AND target_id = $2
         AND id <> $3 AND status IN ('HIDDEN', 'UPHELD') LIMIT 1`,
      [report.targetType, report.targetId, report.id],
    );
    if (!other) await this.setHidden(manager, report, null);
  }

  private async setHidden(
    manager: EntityManager,
    { targetType, targetId }: ContentReport,
    hiddenAt: Date | null,
  ): Promise<void> {
    switch (targetType) {
      case 'JOB':
        await manager.update(Job, targetId, { hiddenAt });
        break;
      case 'MESSAGE':
        await manager.update(Message, targetId, { hiddenAt });
        break;
      case 'REVIEW':
        await this.reviewsService.setHidden(manager, targetId, hiddenAt);
        break;
      case 'PROFILE':
        await manager.update(StudentProfile, { userId: targetId }, { hiddenAt });
        await manager.update(ClientProfile, { userId: targetId }, { hiddenAt });
        break;
    }
  }

  private async audit(
    manager: EntityManager,
    actor: UserActor,
    action: string,
    report: ContentReport,
    after: object,
  ): Promise<void> {
    await this.auditService.record(manager, actor, {
      action,
      entityType: 'content_report',
      entityId: report.id,
      before: { status: report.status },
      after: { ...after, targetType: report.targetType, targetId: report.targetId },
    });
  }
}
