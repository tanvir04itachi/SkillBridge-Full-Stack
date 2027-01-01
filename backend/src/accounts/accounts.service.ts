import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';

import { AuthService } from '@/auth/auth.service';
import { lockRow, sql, sqlOne, sqlPage, SqlParams } from '@/common/database/sql';
import { inTransaction } from '@/common/database/transaction';
import { Role } from '@/common/enums/role.enum';
import { UserStatus } from '@/common/enums/user-status.enum';
import { CursorPage, CursorPageQueryDto } from '@/common/pagination/cursor-page';
import { SYSTEM_ACTOR, UserActor } from '@/common/types/actor.type';
import { ACTIVE_CONTRACT_STATUSES } from '@/contracts/states';
import { ContractsService } from '@/contracts/contracts.service';
import { StudentProfile } from '@/database/entities/student-profile.entity';
import { User } from '@/database/entities/user.entity';
import { FilesService } from '@/files/files.service';
import { BidsService } from '@/jobs/bids.service';
import { JobsService } from '@/jobs/jobs.service';
import { AuditService } from '@/platform/audit.service';
import { DomainEvents } from '@/platform/domain-events.service';
import { ProfilesService } from '@/profiles/profiles.service';
import { DisputesService } from '@/trust/disputes.service';

const ANONYMISE_AFTER_DAYS = 90;

export interface UserFilter {
  q?: string;
  role?: Role;
  status?: UserStatus;
}

/** Suspending, deleting and anonymising accounts (FR-37, BR-13, LEG-05). */
@Injectable()
export class AccountsService {
  private readonly logger = new Logger(AccountsService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly authService: AuthService,
    private readonly bidsService: BidsService,
    private readonly jobsService: JobsService,
    private readonly contractsService: ContractsService,
    private readonly disputesService: DisputesService,
    private readonly profilesService: ProfilesService,
    private readonly filesService: FilesService,
    private readonly auditService: AuditService,
    private readonly domainEvents: DomainEvents,
  ) {}

  async search(filter: UserFilter, page: CursorPageQueryDto): Promise<CursorPage<unknown>> {
    const params = new SqlParams();
    const where: string[] = [];
    if (filter.q) {
      const escaped = filter.q.toLowerCase().replace(/[\\%_]/g, '\\$&');
      const text = params.add(`%${escaped}%`);
      where.push(`(LOWER(u.full_name) LIKE ${text} OR LOWER(u.email) LIKE ${text}
        OR LOWER(u.id) LIKE ${text} OR LOWER(u.organization_name) LIKE ${text})`);
    }
    if (filter.role) where.push(`u.role = ${params.add(filter.role)}`);
    if (filter.status) where.push(`u.status = ${params.add(filter.status)}`);
    return sqlPage(
      this.dataSource,
      {
        fields: `u.id, u.email, u.full_name, u.organization_name, u.role, u.status, u.verified_at,
                 u.last_login_at, u.created_at, u.deleted_at`,
        from: 'users u',
        where,
        params,
        at: 'u.created_at',
        id: 'u.id',
      },
      page,
    );
  }

  async getDetails(userId: string) {
    const user = await sqlOne<Record<string, unknown>>(
      this.dataSource,
      `SELECT u.id, u.email, u.full_name, u.organization_name, u.role, u.status, u.verified_at,
              u.email_confirmed_at, u.last_login_at, u.locked_until, u.created_at, u.deleted_at,
              (u.totp_enabled_at IS NOT NULL) AS two_factor_enabled,
              sp.university_id, sp.graduation_date, sp.contract_cap,
              sp.withdrawn_contract_count, sp.missed_deadline_count,
              COALESCE(sp.rating_average, cp.rating_average) AS rating_average,
              COALESCE(sp.rating_count, cp.rating_count) AS rating_count,
              (SELECT count(*) FROM jobs j WHERE j.client_id = u.id) AS job_count,
              (SELECT count(*) FROM bids b WHERE b.student_id = u.id) AS bid_count,
              (SELECT count(*) FROM contracts c WHERE u.id IN (c.client_id, c.student_id))
                AS contract_count,
              (SELECT count(*) FROM content_reports r WHERE r.owner_id = u.id
                AND r.status = 'UPHELD') AS upheld_report_count
       FROM users u LEFT JOIN student_profiles sp ON sp.user_id = u.id
       LEFT JOIN client_profiles cp ON cp.user_id = u.id WHERE u.id = $1`,
      [userId],
    );
    if (!user) throw new NotFoundException('User not found.');
    const history = await sql(
      this.dataSource,
      `SELECT id, actor_id, action, after_values, created_at FROM audit_logs
       WHERE entity_type = 'user' AND entity_id = $1 ORDER BY created_at DESC, id DESC LIMIT 20`,
      [userId],
    );
    return { ...user, history };
  }

  async suspend(actor: UserActor, userId: string, reason: string): Promise<void> {
    await inTransaction(this.dataSource, (manager) =>
      this.suspendIn(manager, actor, userId, reason),
    );
    this.announceClosed(userId);
  }

  /** Suspends inside the caller's transaction. Call `announceClosed` after it commits. */
  async suspendIn(
    manager: EntityManager,
    actor: UserActor,
    userId: string,
    reason: string,
  ): Promise<void> {
    const user = await lockRow(manager, User, { id: userId }, 'User');
    this.assertMayManage(actor, user);
    if (user.status === UserStatus.SUSPENDED) {
      throw new ConflictException('This account is already suspended.');
    }
    await manager.update(User, userId, {
      status: UserStatus.SUSPENDED,
      statusBeforeSuspension: user.status,
    });
    await this.authService.closeAccountSessions(manager, userId);

    const contracts = await this.contractsService.lockActiveForUser(manager, userId);
    for (const contract of contracts) {
      if (contract.status === 'AWAITING_ESCROW') {
        await this.contractsService.cancelUnfunded(
          manager,
          contract,
          'CANCELLED_BEFORE_FUNDING',
          SYSTEM_ACTOR,
        );
      } else if (contract.status !== 'DISPUTED') {
        await this.disputesService.raiseForSuspension(manager, contract);
      }
    }
    await this.audit(manager, actor, 'USER_SUSPENDED', user, UserStatus.SUSPENDED, reason);
    await this.domainEvents.publish(manager, 'account.suspended', [userId], { reason });
  }

  async reinstate(actor: UserActor, userId: string, reason: string): Promise<void> {
    await inTransaction(this.dataSource, async (manager) => {
      const user = await lockRow(manager, User, { id: userId }, 'User');
      this.assertMayManage(actor, user);
      if (user.status !== UserStatus.SUSPENDED) {
        throw new ConflictException('This account is not suspended.');
      }
      const status = user.statusBeforeSuspension ?? UserStatus.ACTIVE;
      await manager.update(User, userId, { status, statusBeforeSuspension: null });
      await this.audit(manager, actor, 'USER_REINSTATED', user, status, reason);
      await this.domainEvents.publish(manager, 'account.reinstated', [userId]);
    });
    this.domainEvents.signal('matching.changed', undefined);
  }

  async requestReverification(actor: UserActor, userId: string, reason: string): Promise<void> {
    await inTransaction(this.dataSource, async (manager) => {
      const user = await lockRow(manager, User, { id: userId }, 'User');
      if (user.role !== Role.STUDENT) {
        throw new ConflictException('Only students are verified.');
      }
      await this.profilesService.requireVerification(manager, user, reason, actor);
    });
    this.domainEvents.signal('matching.changed', undefined);
  }

  /** Sets a personal contract limit for a student, or restores the default with null (FR-34.1). */
  async setContractCap(actor: UserActor, userId: string, contractCap: number | null) {
    await inTransaction(this.dataSource, async (manager) => {
      const profile = await lockRow(manager, StudentProfile, { userId }, 'Student');
      await manager.update(StudentProfile, { userId }, { contractCap });
      await this.auditService.record(manager, actor, {
        action: 'CONTRACT_CAP_CHANGED',
        entityType: 'user',
        entityId: userId,
        before: { contractCap: profile.contractCap },
        after: { contractCap },
      });
    });
    this.domainEvents.signal('matching.changed', undefined);
    return { id: userId, contractCap };
  }

  /** Closes an account. Money and contracts must be settled first (BR-13). */
  async delete(actor: UserActor, userId: string, reason: string | null): Promise<void> {
    await inTransaction(this.dataSource, async (manager) => {
      const user = await lockRow(manager, User, { id: userId }, 'User');
      if (actor.id !== userId) this.assertMayManage(actor, user);
      if (user.role === Role.ADMIN) {
        throw new ForbiddenException('Administrator accounts cannot be deleted here.');
      }
      const blockers = await this.findBlockers(manager, userId);
      if (blockers.length > 0) {
        throw new ConflictException({
          type: 'https://skillbridge.local/problems/account-not-settled',
          title: 'Account cannot be deleted yet',
          message: 'Settle these items before deleting the account.',
          errors: blockers,
        });
      }
      if (user.role === Role.CLIENT) await this.jobsService.cancelAllForClient(manager, userId);
      if (user.role === Role.STUDENT) await this.bidsService.withdrawAllForStudent(manager, userId);
      await manager.update(User, userId, { status: UserStatus.DELETED, deletedAt: new Date() });
      await this.authService.closeAccountSessions(manager, userId);
      await this.audit(manager, actor, 'USER_DELETED', user, UserStatus.DELETED, reason);
    });
    this.announceClosed(userId);
  }

  /** Disconnects live connections and refreshes recommendations. */
  announceClosed(userId: string): void {
    this.domainEvents.signal('account.closed', { userId });
    this.domainEvents.signal('matching.changed', undefined);
  }

  /**
   * Removes personal data 90 days after deletion. Contracts, ledger entries and reviews stay,
   * linked only to an account without a name.
   */
  async anonymiseDeleted(): Promise<number> {
    const due = await sql<{ id: string }>(
      this.dataSource,
      `SELECT id FROM users WHERE deleted_at <= now() - make_interval(days => $1)
         AND anonymised_at IS NULL ORDER BY id LIMIT 100`,
      [ANONYMISE_AFTER_DAYS],
    );
    for (const { id } of due) {
      try {
        await this.anonymise(id);
      } catch (error) {
        this.logger.error(`Could not anonymise ${id}.`, (error as Error).stack);
      }
    }
    return due.length;
  }

  private async anonymise(userId: string): Promise<void> {
    // Files first: if the rest fails, the next run repeats it and finds the files already gone.
    const files = await sql<{ id: string }>(
      this.dataSource,
      `SELECT f.id FROM files f WHERE f.deleted_at IS NULL AND f.owner_id = $1 AND (
         EXISTS (SELECT 1 FROM verification_requests v WHERE v.document_file_id = f.id)
         OR EXISTS (SELECT 1 FROM skill_certificates c WHERE c.file_id = f.id))`,
      [userId],
    );
    for (const { id } of files) await this.filesService.purge(id);

    await inTransaction(this.dataSource, async (manager) => {
      const statements = [
        `UPDATE users SET email = LOWER(id) || '@deleted.invalid', full_name = 'Deleted user',
           organization_name = CASE WHEN organization_name IS NOT NULL THEN 'Deleted organisation' END,
           password_hash = '!', totp_secret = NULL, totp_enabled_at = NULL,
           email_confirmation_token_hash = NULL, password_reset_token_hash = NULL,
           anonymised_at = now() WHERE id = $1`,
        `UPDATE student_profiles SET programme = NULL, batch = NULL, biography = NULL,
           portfolio_url = NULL, university_id = NULL, graduation_date = NULL WHERE user_id = $1`,
        `UPDATE client_profiles SET organization_name = 'Deleted organisation', website = NULL,
           contact_person = NULL, biography = NULL WHERE user_id = $1`,
        `UPDATE verification_requests SET student_id_number = 'deleted-' || LOWER(id)
           WHERE user_id = $1`,
        `UPDATE payout_accounts SET account_encrypted = NULL, last_four = '0000' WHERE user_id = $1`,
        'DELETE FROM emails WHERE user_id = $1',
        'DELETE FROM notifications WHERE user_id = $1',
        'DELETE FROM refresh_tokens WHERE user_id = $1',
        'DELETE FROM recovery_codes WHERE user_id = $1',
        'DELETE FROM user_blocks WHERE $1 IN (blocker_id, blocked_id)',
      ];
      for (const statement of statements) await manager.query(statement, [userId]);
    });
  }

  private async findBlockers(manager: EntityManager, userId: string) {
    const rows = await sql<{ field: string; message: string }>(
      manager,
      `SELECT 'contract' AS field, c.id || ' is ' || c.status AS message FROM contracts c
         WHERE $1 IN (c.client_id, c.student_id) AND c.status = ANY($2::varchar[])
       UNION ALL
       SELECT 'dispute', d.id || ' is not resolved' FROM disputes d
         JOIN contracts c ON c.id = d.contract_id
         WHERE $1 IN (c.client_id, c.student_id) AND d.status <> 'RESOLVED'
       UNION ALL
       SELECT 'wallet', 'The wallet balance is not zero' FROM wallets w
         WHERE w.user_id = $1 AND w.available_poisha + w.locked_poisha > 0
       UNION ALL
       SELECT 'withdrawal', p.id || ' is pending' FROM payouts p
         WHERE p.user_id = $1 AND p.status = 'PENDING'`,
      [userId, ACTIVE_CONTRACT_STATUSES],
    );
    return rows.map(({ field, message }) => ({ field, message }));
  }

  /** Staff cannot act on themselves or on administrators, and only administrators on moderators. */
  private assertMayManage(actor: UserActor, user: User): void {
    const isAllowed =
      actor.id !== user.id &&
      user.role !== Role.ADMIN &&
      (user.role !== Role.MODERATOR || actor.role === Role.ADMIN);
    if (!isAllowed) throw new ForbiddenException('You may not change this account.');
  }

  private async audit(
    manager: EntityManager,
    actor: UserActor,
    action: string,
    user: User,
    status: UserStatus,
    reason: string | null,
  ): Promise<void> {
    await this.auditService.record(manager, actor, {
      action,
      entityType: 'user',
      entityId: user.id,
      before: { status: user.status },
      after: { status, ...(reason ? { reason } : {}) },
    });
  }
}
