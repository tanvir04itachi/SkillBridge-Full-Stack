import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, IsNull } from 'typeorm';

import { lockRow, sql } from '@/common/database/sql';
import { inTransaction } from '@/common/database/transaction';
import { UserStatus } from '@/common/enums/user-status.enum';
import { UserActor } from '@/common/types/actor.type';
import { addMonths, DAY_MS, todayInDhaka } from '@/common/utils/dates';
import { AlumniAccess, StudyModeWindow } from '@/database/entities/student.entities';
import { StudentProfile } from '@/database/entities/student-profile.entity';
import { User } from '@/database/entities/user.entity';
import { AuditService } from '@/platform/audit.service';
import { DomainEvents } from '@/platform/domain-events.service';
import { EligibilityService } from '@/wellbeing/eligibility.service';

const MAX_STUDY_DAYS = 60;
const ALUMNI_MONTHS = 24;

export interface StudyModeInput {
  startsOn?: string;
  endsOn: string;
  confirmActiveContracts?: boolean;
}

/** Study breaks (FR-33) and the alumni tier (FR-35). */
@Injectable()
export class WellbeingService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly eligibilityService: EligibilityService,
    private readonly domainEvents: DomainEvents,
    private readonly auditService: AuditService,
  ) {}

  async getStudyMode(studentId: string) {
    const today = todayInDhaka();
    const window = await this.dataSource.getRepository(StudyModeWindow).findOneBy({
      studentId,
      endedAt: IsNull(),
    });
    if (!window || window.endsOn < today) return { isActive: false, startsOn: null, endsOn: null };
    return {
      isActive: window.startsOn <= today,
      startsOn: window.startsOn,
      endsOn: window.endsOn,
    };
  }

  async startStudyMode(studentId: string, input: StudyModeInput) {
    const today = todayInDhaka();
    const startsOn = input.startsOn ?? today;
    const days = (Date.parse(input.endsOn) - Date.parse(startsOn)) / DAY_MS + 1;
    if (startsOn < today) throw new BadRequestException('The start date must not be in the past.');
    if (days < 1 || days > MAX_STUDY_DAYS) {
      throw new BadRequestException(`A study break lasts from 1 to ${MAX_STUDY_DAYS} days.`);
    }
    await inTransaction(this.dataSource, async (manager) => {
      await lockRow(manager, User, { id: studentId }, 'Account');
      const windows = manager.getRepository(StudyModeWindow);
      const open = await windows.findOneBy({ studentId, endedAt: IsNull() });
      if (open && open.endsOn >= today) {
        throw new ConflictException('A study break is already set. End it before setting another.');
      }
      if (open) await windows.update(open.id, { endedAt: new Date() });

      const active = await this.eligibilityService.countActiveContracts(studentId, manager);
      if (active > 0 && !input.confirmActiveContracts) {
        throw new ConflictException({
          type: 'https://skillbridge.local/problems/active-contracts-confirmation',
          title: 'Confirmation required',
          message:
            `You have ${active} active contract(s). Their deadlines will not change. ` +
            'Send confirmActiveContracts: true to continue.',
        });
      }
      await windows.save(windows.create({ studentId, startsOn, endsOn: input.endsOn }));
    });
    this.domainEvents.signal('matching.changed', undefined);
    return this.getStudyMode(studentId);
  }

  async endStudyMode(studentId: string): Promise<void> {
    const result = await this.dataSource
      .getRepository(StudyModeWindow)
      .update({ studentId, endedAt: IsNull() }, { endedAt: new Date() });
    if (!result.affected) throw new NotFoundException('No study break is set.');
    this.domainEvents.signal('matching.changed', undefined);
  }

  /** Closes breaks whose last day has passed. Eligibility already ignores them by date. */
  async closeFinishedStudyBreaks(): Promise<number> {
    return inTransaction(this.dataSource, async (manager) => {
      const closed = await sql<{ studentId: string }>(
        manager,
        `UPDATE study_mode_windows SET ended_at = now()
         WHERE ended_at IS NULL AND ends_on < $1 RETURNING student_id`,
        [todayInDhaka()],
      );
      for (const { studentId } of closed) {
        await this.domainEvents.publish(manager, 'study-mode.ended', [studentId]);
      }
      return closed.length;
    });
  }

  async getAlumniAccess(userId: string) {
    const [user, access, profile] = await Promise.all([
      this.dataSource.getRepository(User).findOneByOrFail({ id: userId }),
      this.dataSource.getRepository(AlumniAccess).findOneBy({ userId }),
      this.dataSource.getRepository(StudentProfile).findOneBy({ userId }),
    ]);
    const graduationDate = profile?.graduationDate ?? null;
    return {
      status: user.status,
      graduationDate,
      canActivate:
        user.status === UserStatus.ACTIVE &&
        user.verifiedAt !== null &&
        this.isWithinAlumniPeriod(graduationDate),
      activatedAt: access?.activatedAt ?? null,
      expiresAt: access?.expiresAt ?? null,
    };
  }

  async activateAlumni(actor: UserActor) {
    await inTransaction(this.dataSource, async (manager) => {
      const user = await lockRow(manager, User, { id: actor.id }, 'Account');
      if (user.status !== UserStatus.ACTIVE || !user.verifiedAt) {
        throw new ConflictException(
          'Only a verified student account can become an alumni account.',
        );
      }
      const profile = await manager.findOneBy(StudentProfile, { userId: actor.id });
      const graduationDate = profile?.graduationDate ?? null;
      if (!graduationDate || !this.isWithinAlumniPeriod(graduationDate)) {
        throw new ConflictException(
          `Alumni access starts after your graduation date and ends ${ALUMNI_MONTHS} months later.`,
        );
      }
      await manager.upsert(
        AlumniAccess,
        {
          userId: actor.id,
          activatedAt: new Date(),
          expiresAt: this.alumniExpiry(graduationDate),
          expiryNoticeAt: null,
        },
        ['userId'],
      );
      await manager.update(User, actor.id, { status: UserStatus.ALUMNI });
      await this.auditService.record(manager, actor, {
        action: 'ALUMNI_ACTIVATED',
        entityType: 'user',
        entityId: actor.id,
      });
    });
    this.domainEvents.signal('matching.changed', undefined);
    return this.getAlumniAccess(actor.id);
  }

  /** Warns alumni 30 days before their access ends, and archives those whose access has ended. */
  async updateAlumniAccess(): Promise<number> {
    return inTransaction(this.dataSource, async (manager) => {
      const expiring = await sql<{ userId: string; expiresAt: Date }>(
        manager,
        `UPDATE alumni_access SET expiry_notice_at = now()
         WHERE expiry_notice_at IS NULL AND expires_at > now()
           AND expires_at <= now() + interval '30 days'
         RETURNING user_id, expires_at`,
      );
      for (const { userId, expiresAt } of expiring) {
        await this.domainEvents.publish(manager, 'alumni.expiring', [userId], {
          expiresOn: todayInDhaka(expiresAt),
        });
      }
      const expired = await sql<{ id: string }>(
        manager,
        `UPDATE users u SET status = 'ARCHIVED' FROM alumni_access a
         WHERE a.user_id = u.id AND u.status = 'ALUMNI' AND a.expires_at <= now() RETURNING u.id`,
      );
      for (const { id } of expired) {
        await this.domainEvents.publish(manager, 'alumni.expired', [id]);
      }
      return expiring.length + expired.length;
    });
  }

  private isWithinAlumniPeriod(graduationDate: string | null): boolean {
    return (
      graduationDate !== null &&
      graduationDate < todayInDhaka() &&
      this.alumniExpiry(graduationDate) > new Date()
    );
  }

  private alumniExpiry(graduationDate: string): Date {
    return new Date(`${addMonths(graduationDate, ALUMNI_MONTHS)}T00:00:00+06:00`);
  }
}
