import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Interval } from '@nestjs/schedule';
import { DataSource } from 'typeorm';

import { AccountsService } from '@/accounts/accounts.service';
import { sql } from '@/common/database/sql';
import { MINUTE_MS } from '@/common/utils/dates';
import { ContractTimers } from '@/contracts/contract-timers.service';
import { FilesService } from '@/files/files.service';
import { JobsService } from '@/jobs/jobs.service';
import { DisputesService } from '@/trust/disputes.service';
import { ReviewsService } from '@/trust/reviews.service';
import { WellbeingService } from '@/wellbeing/wellbeing.service';

/**
 * Conversations whose messages are no longer kept (SRS data retention table): two years after the
 * contract ended, or 90 days after the job closed when the bid never led to a contract. The second
 * group stays while a report about one of its messages is undecided.
 */
const OLD_CONVERSATIONS = `
  SELECT cv.id FROM conversations cv JOIN contracts c ON c.id = cv.contract_id
  WHERE c.ended_at < now() - interval '2 years'
  UNION ALL
  SELECT cv.id FROM conversations cv JOIN bids b ON b.id = cv.bid_id JOIN jobs j ON j.id = b.job_id
  WHERE cv.contract_id IS NULL AND j.status IN ('CLOSED', 'EXPIRED', 'CANCELLED')
    AND j.updated_at < now() - interval '90 days'
    AND NOT EXISTS (SELECT 1 FROM content_reports r JOIN messages rm ON rm.id = r.target_id
      WHERE r.target_type = 'MESSAGE' AND r.status IN ('OPEN', 'HIDDEN')
        AND rm.conversation_id = cv.id)`;

/** Other rows that are kept only for a limited time. */
const EXPIRED_ROWS: Record<string, string> = {
  notifications: `DELETE FROM notifications WHERE created_at < now() - interval '12 months'`,
  'gateway payloads': `UPDATE gateway_events SET payload = NULL
    WHERE payload IS NOT NULL AND created_at < now() - interval '24 months'`,
  'finished queue items': `DELETE FROM job_queue
    WHERE status = 'DONE' AND finished_at < now() - interval '7 days'`,
  'idempotency keys': `DELETE FROM idempotency_keys WHERE created_at < now() - interval '30 days'`,
};

/** Work that depends on time passing (FR-44.4). Every task can safely run again at any time. */
@Injectable()
export class ScheduledTasksService {
  private readonly logger = new Logger(ScheduledTasksService.name);
  private running = false;

  constructor(
    private readonly dataSource: DataSource,
    private readonly configService: ConfigService,
    private readonly jobsService: JobsService,
    private readonly contractTimers: ContractTimers,
    private readonly reviewsService: ReviewsService,
    private readonly disputesService: DisputesService,
    private readonly wellbeingService: WellbeingService,
    private readonly accountsService: AccountsService,
    private readonly filesService: FilesService,
  ) {}

  @Interval(MINUTE_MS)
  async tick(): Promise<void> {
    if (this.running || !this.configService.get<boolean>('backgroundJobs')) return;
    this.running = true;
    try {
      await this.runAll();
    } finally {
      this.running = false;
    }
  }

  async runAll(): Promise<void> {
    const tasks: Record<string, () => Promise<number>> = {
      'expire jobs': () => this.jobsService.expireDue(),
      'cancel unfunded contracts': () => this.contractTimers.cancelUnfunded(),
      'remind deadlines': () => this.contractTimers.remindDeadlines(),
      'mark overdue contracts': () => this.contractTimers.markOverdue(),
      'remind reviews': () => this.contractTimers.remindReviews(),
      'approve automatically': () => this.contractTimers.autoApprove(),
      'publish reviews': () => this.reviewsService.publishDue(),
      'close dispute responses': () => this.disputesService.closeResponseWindows(),
      'escalate disputes': () => this.disputesService.escalateOverdue(),
      'end study breaks': () => this.wellbeingService.closeFinishedStudyBreaks(),
      'update alumni access': () => this.wellbeingService.updateAlumniAccess(),
      'anonymise accounts': () => this.accountsService.anonymiseDeleted(),
      'delete old messages': () => this.deleteOldMessages(),
      'delete expired rows': () => this.deleteExpiredRows(),
    };
    for (const [name, task] of Object.entries(tasks)) {
      try {
        const count = await task();
        if (count > 0) this.logger.log(`Scheduled task "${name}" handled ${count} item(s).`);
      } catch (error) {
        // One failing task must not stop the others (NFR-24).
        this.logger.error(`Scheduled task "${name}" failed.`, (error as Error).stack);
      }
    }
  }

  /** Deletes the messages of old conversations together with their files (FR-30.4). */
  private async deleteOldMessages(): Promise<number> {
    const files = await sql<{ id: string }>(
      this.dataSource,
      `SELECT f.id FROM messages m JOIN files f ON f.id = m.file_id
       WHERE f.deleted_at IS NULL AND m.conversation_id IN (${OLD_CONVERSATIONS}) LIMIT 500`,
    );
    for (const { id } of files) await this.filesService.purge(id);
    return this.change(`DELETE FROM messages WHERE conversation_id IN (${OLD_CONVERSATIONS})
      AND NOT EXISTS (SELECT 1 FROM files f WHERE f.id = file_id AND f.deleted_at IS NULL)`);
  }

  private async deleteExpiredRows(): Promise<number> {
    let count = 0;
    for (const statement of Object.values(EXPIRED_ROWS)) count += await this.change(statement);
    return count;
  }

  private async change(statement: string): Promise<number> {
    const [, count] = (await this.dataSource.query(statement)) as [unknown[], number];
    return count;
  }
}
