import { Injectable, Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';

import { inTransaction } from '@/common/database/transaction';
import { SYSTEM_ACTOR } from '@/common/types/actor.type';
import { DAY_MS, HOUR_MS } from '@/common/utils/dates';
import { ContractsService } from '@/contracts/contracts.service';
import { DeliveryService } from '@/contracts/delivery.service';
import { Contract, Submission } from '@/database/entities/marketplace.entities';
import { SettingsService } from '@/platform/settings.service';

const REMINDER_HOURS = 24;

/** Changes that happen when time passes. Each contract is handled in its own transaction. */
@Injectable()
export class ContractTimers {
  private readonly logger = new Logger(ContractTimers.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly contractsService: ContractsService,
    private readonly deliveryService: DeliveryService,
    private readonly settingsService: SettingsService,
  ) {}

  /** Cancels awards that were not funded in time (FR-16.5). */
  async cancelUnfunded(): Promise<number> {
    const ids = await this.contractsService.findIds(
      "c.status = 'AWAITING_ESCROW' AND c.funding_due_at <= now()",
    );
    return this.forEach(ids, async (id) =>
      inTransaction(this.dataSource, async (manager) => {
        const contract = await this.contractsService.lockById(manager, id);
        if (contract.status !== 'AWAITING_ESCROW') return;
        await this.contractsService.cancelUnfunded(manager, contract, 'UNFUNDED', SYSTEM_ACTOR);
      }),
    );
  }

  async remindDeadlines(): Promise<number> {
    const ids = await this.contractsService.findIds(
      `c.status = 'IN_PROGRESS' AND c.deadline_reminder_at IS NULL AND c.deadline_at > now()
       AND c.deadline_at <= now() + make_interval(hours => $1)`,
      [REMINDER_HOURS],
    );
    return this.forEach(ids, async (id) =>
      inTransaction(this.dataSource, async (manager) => {
        const contract = await this.contractsService.lockById(manager, id);
        if (contract.status !== 'IN_PROGRESS' || contract.deadlineReminderAt) return;
        await manager.update(Contract, id, { deadlineReminderAt: new Date() });
        await this.contractsService.notify(manager, contract, 'deadline.approaching', [
          contract.studentId,
        ]);
      }),
    );
  }

  /** Only a contract without any submission can become overdue (FR-51). */
  async markOverdue(): Promise<number> {
    const ids = await this.contractsService.findIds(
      `c.status = 'IN_PROGRESS' AND c.deadline_at <= now()
       AND NOT EXISTS (SELECT 1 FROM submissions s WHERE s.contract_id = c.id)`,
    );
    return this.forEach(ids, async (id) =>
      inTransaction(this.dataSource, async (manager) => {
        const contract = await this.contractsService.lockById(manager, id);
        if (contract.status !== 'IN_PROGRESS' || contract.deadlineAt > new Date()) return;
        if (await manager.existsBy(Submission, { contractId: id })) return;
        await this.contractsService.move(manager, contract, 'OVERDUE');
        await this.contractsService.addEvent(manager, id, SYSTEM_ACTOR, 'OVERDUE');
        await this.contractsService.notify(manager, contract, 'contract.overdue', [
          contract.studentId,
          contract.clientId,
        ]);
      }),
    );
  }

  /**
   * Reminds the client halfway through the review period and again near its end.
   * After an outage the second reminder still leaves time to answer.
   */
  async remindReviews(): Promise<number> {
    const { autoApprovalDays } = await this.settingsService.get();
    const window = autoApprovalDays * DAY_MS;
    const leadTimes = [window / 2, window / 7];
    const ids = await this.contractsService.findIds(
      `c.status = 'IN_REVIEW' AND c.review_reminders < 2 AND c.review_due_at
         <= now() + make_interval(hours => CASE c.review_reminders WHEN 0 THEN $1::int ELSE $2::int END)`,
      leadTimes.map((time) => Math.ceil(time / HOUR_MS)),
    );
    return this.forEach(ids, async (id) =>
      inTransaction(this.dataSource, async (manager) => {
        const contract = await this.contractsService.lockById(manager, id);
        if (contract.status !== 'IN_REVIEW' || !contract.reviewDueAt) return;
        const reviewReminders = contract.reviewReminders + 1;
        const earliest = Date.now() + leadTimes[1] - HOUR_MS;
        const reviewDueAt =
          reviewReminders === 2
            ? new Date(Math.max(contract.reviewDueAt.getTime(), earliest))
            : contract.reviewDueAt;
        await manager.update(Contract, id, { reviewReminders, reviewDueAt });
        await this.contractsService.notify(
          manager,
          contract,
          'work.review-reminder',
          [contract.clientId],
          { reviewDueAt },
        );
      }),
    );
  }

  async autoApprove(): Promise<number> {
    const ids = await this.contractsService.findIds(
      "c.status = 'IN_REVIEW' AND c.review_due_at <= now() AND c.review_reminders >= 2",
    );
    return this.forEach(ids, (id) => this.deliveryService.autoApprove(id, SYSTEM_ACTOR));
  }

  private async forEach(ids: string[], work: (id: string) => Promise<void>): Promise<number> {
    let done = 0;
    for (const id of ids) {
      try {
        await work(id);
        done += 1;
      } catch (error) {
        this.logger.error(`Scheduled work failed for ${id}.`, (error as Error).stack);
      }
    }
    return done;
  }
}
