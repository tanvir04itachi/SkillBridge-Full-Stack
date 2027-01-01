import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';

import { lockRow, sql, sqlOne } from '@/common/database/sql';
import { inTransaction } from '@/common/database/transaction';
import { UserStatus } from '@/common/enums/user-status.enum';
import { UserActor } from '@/common/types/actor.type';
import { todayInDhaka } from '@/common/utils/dates';
import { ClientProfile } from '@/database/entities/client-profile.entity';
import { StudentProfile } from '@/database/entities/student-profile.entity';
import { User } from '@/database/entities/user.entity';
import { AuditService } from '@/platform/audit.service';
import { DomainEvents } from '@/platform/domain-events.service';
import { UpdateClientProfileDto, UpdateStudentProfileDto } from '@/profiles/profiles.dto';
import { SkillsService } from '@/skills/skills.service';
import { UniversitiesService } from '@/universities/universities.service';

/** Accounts that other people can still see. */
const VISIBLE = `u.deleted_at IS NULL AND u.status NOT IN ('PENDING_EMAIL', 'SUSPENDED', 'DELETED')`;
const RECENT_ITEMS = 10;

interface ClientSummary {
  id: string;
  ratingAverage: number;
  ratingCount: number;
  completedContractCount: number;
  totalContracts: number;
  disputeRatePercent: number;
}

/** Client figures shown wherever a student decides whether to work with them (FR-08.1). */
export const CLIENT_STATS_SQL = `
  cp.rating_average, cp.rating_count, cp.completed_contract_count,
  (SELECT count(*) FROM contracts c WHERE c.client_id = cp.user_id AND c.funded_at IS NOT NULL)
    AS total_contracts,
  COALESCE((SELECT round(100.0 * count(d.id) / NULLIF(count(*), 0), 1)
    FROM contracts c LEFT JOIN disputes d ON d.contract_id = c.id
    WHERE c.client_id = cp.user_id AND c.funded_at IS NOT NULL), 0) AS dispute_rate_percent`;

@Injectable()
export class ProfilesService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly skillsService: SkillsService,
    private readonly universitiesService: UniversitiesService,
    private readonly auditService: AuditService,
    private readonly domainEvents: DomainEvents,
  ) {}

  /** Public profile. It never contains contact details, documents or money (FR-07.2). */
  async getPublicStudent(studentId: string) {
    const profile = await sqlOne<Record<string, unknown>>(
      this.dataSource,
      `SELECT u.id, u.full_name AS display_name, un.name AS university_name, sp.programme, sp.batch,
              CASE WHEN sp.hidden_at IS NULL THEN sp.biography END AS biography,
              CASE WHEN sp.hidden_at IS NULL THEN sp.portfolio_url END AS portfolio_url,
              sp.availability_status, sp.rating_average, sp.rating_count,
              sp.completed_contract_count, sp.withdrawn_contract_count, sp.missed_deadline_count,
              (u.status IN ('ALUMNI', 'ARCHIVED')) AS is_alumni,
              (u.status = 'ACTIVE' AND u.verified_at IS NOT NULL
                AND COALESCE(sp.graduation_date >= $2::date, false)) AS is_verified_student,
              EXISTS (SELECT 1 FROM study_mode_windows w WHERE w.student_id = u.id
                AND w.ended_at IS NULL AND $2::date BETWEEN w.starts_on AND w.ends_on)
                AS is_on_study_break
       FROM users u JOIN student_profiles sp ON sp.user_id = u.id
       LEFT JOIN universities un ON un.id = sp.university_id
       WHERE u.id = $1 AND u.role = 'STUDENT' AND ${VISIBLE}`,
      [studentId, todayInDhaka()],
    );
    if (!profile) throw new NotFoundException('Student not found.');
    const [skills, portfolio, reviews] = await Promise.all([
      this.skillsService.listForStudent(studentId),
      sql(
        this.dataSource,
        `SELECT id AS contract_id, scope ->> 'title' AS title, ended_at AS completed_at
         FROM contracts WHERE student_id = $1 AND status = 'COMPLETED' AND portfolio_consent
         ORDER BY ended_at DESC LIMIT $2`,
        [studentId, RECENT_ITEMS],
      ),
      this.recentReviews(studentId),
    ]);
    return { ...profile, skills, portfolio, reviews };
  }

  async getPublicClient(clientId: string) {
    const profile = await sqlOne<ClientSummary>(
      this.dataSource,
      `SELECT u.id, cp.organization_name, cp.organization_type,
              CASE WHEN cp.hidden_at IS NULL THEN cp.website END AS website,
              CASE WHEN cp.hidden_at IS NULL THEN cp.biography END AS biography,
              'EMAIL_CONFIRMED' AS trust_label, ${CLIENT_STATS_SQL}
       FROM users u JOIN client_profiles cp ON cp.user_id = u.id
       WHERE u.id = $1 AND u.role = 'CLIENT' AND ${VISIBLE}`,
      [clientId],
    );
    if (!profile) throw new NotFoundException('Client not found.');
    return { ...profile, reviews: await this.recentReviews(clientId) };
  }

  async getOwnStudent(studentId: string) {
    const [profile, skills, reviews] = await Promise.all([
      this.dataSource.getRepository(StudentProfile).findOneBy({ userId: studentId }),
      this.skillsService.listForStudent(studentId),
      this.skillsService.listReviewsOfStudent(studentId),
    ]);
    if (!profile) throw new NotFoundException('Profile not found.');
    const { hiddenAt, ...details } = profile;
    return { ...details, isHidden: hiddenAt !== null, skills, ...reviews };
  }

  async getOwnClient(clientId: string) {
    const profile = await this.dataSource
      .getRepository(ClientProfile)
      .findOneBy({ userId: clientId });
    if (!profile) throw new NotFoundException('Profile not found.');
    const { hiddenAt, ...details } = profile;
    return { ...details, isHidden: hiddenAt !== null };
  }

  /** Changing the university or graduation date of a verified student needs a new check (FR-07.3). */
  async updateStudent(actor: UserActor, dto: UpdateStudentProfileDto) {
    if (dto.graduationDate && dto.graduationDate <= todayInDhaka()) {
      throw new BadRequestException('The graduation date must be in the future.');
    }
    if (dto.universityId && !(await this.universitiesService.findById(dto.universityId))) {
      throw new NotFoundException('University not found.');
    }
    await inTransaction(this.dataSource, async (manager) => {
      const user = await lockRow(manager, User, { id: actor.id }, 'Account');
      const profile = await lockRow(manager, StudentProfile, { userId: actor.id }, 'Profile');
      const identityChanged =
        (dto.universityId !== undefined && dto.universityId !== profile.universityId) ||
        (dto.graduationDate !== undefined && dto.graduationDate !== profile.graduationDate);
      if (identityChanged && [UserStatus.ALUMNI, UserStatus.ARCHIVED].includes(user.status)) {
        throw new ConflictException('Alumni cannot change their university or graduation date.');
      }
      if (Object.values(dto).some((value) => value !== undefined)) {
        await manager.update(StudentProfile, actor.id, { ...dto });
      }
      if (identityChanged && user.status === UserStatus.ACTIVE) {
        await this.requireVerification(
          manager,
          user,
          'Your university or graduation date changed.',
          actor,
        );
      }
    });
    this.domainEvents.signal('matching.changed', undefined);
    return this.getOwnStudent(actor.id);
  }

  async updateClient(actor: UserActor, dto: UpdateClientProfileDto) {
    if (Object.values(dto).some((value) => value !== undefined)) {
      await inTransaction(this.dataSource, async (manager) => {
        await manager.update(ClientProfile, actor.id, { ...dto });
        if (dto.organizationName) {
          await manager.update(User, actor.id, { organizationName: dto.organizationName });
        }
      });
    }
    return this.getOwnClient(actor.id);
  }

  /** Stops new bids until the student is verified again. Existing contracts continue (FR-03.9). */
  async requireVerification(
    manager: EntityManager,
    user: User,
    reason: string,
    actor: UserActor,
  ): Promise<void> {
    if (user.status !== UserStatus.ACTIVE) {
      throw new ConflictException(`Only an active student can be verified again (${user.status}).`);
    }
    await manager.update(User, user.id, {
      status: UserStatus.PENDING_VERIFICATION,
      verifiedAt: null,
    });
    await this.auditService.record(manager, actor, {
      action: 'REVERIFICATION_REQUESTED',
      entityType: 'user',
      entityId: user.id,
      before: { status: user.status },
      after: { status: UserStatus.PENDING_VERIFICATION, reason },
    });
    await this.domainEvents.publish(manager, 'verification.required', [user.id], { reason });
  }

  private async recentReviews(userId: string) {
    return sql(
      this.dataSource,
      `SELECT r.id, r.rating, r.comment, r.response, r.published_at, u.full_name AS reviewer_name
       FROM reviews r JOIN users u ON u.id = r.reviewer_id
       WHERE r.reviewee_id = $1 AND r.published_at IS NOT NULL AND r.hidden_at IS NULL
       ORDER BY r.published_at DESC LIMIT $2`,
      [userId, RECENT_ITEMS],
    );
  }
}
