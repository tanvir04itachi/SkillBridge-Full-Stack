import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager, In } from 'typeorm';

import { lockRow, sql, sqlPage, SqlParams } from '@/common/database/sql';
import { inTransaction } from '@/common/database/transaction';
import { CursorPage, CursorPageQueryDto } from '@/common/pagination/cursor-page';
import { Actor, UserActor } from '@/common/types/actor.type';
import { isDuplicateError } from '@/common/utils/database-errors';
import {
  EVIDENCE_SOURCES,
  EvidenceSource,
  Skill,
  SkillCategory,
  SkillCertificate,
  SkillLevel,
  SkillProposal,
  StudentSkill,
} from '@/database/entities/student.entities';
import { User } from '@/database/entities/user.entity';
import { FilesService, UploadedContent } from '@/files/files.service';
import { AuditService } from '@/platform/audit.service';
import { DomainEvents } from '@/platform/domain-events.service';

const MAX_SKILLS = 20;
const PROVEN_CONTRACTS = 3;
const PROVEN_RATING = 4;

export interface StudentSkillView {
  skillId: string;
  name: string;
  categoryId: string;
  level: SkillLevel;
  evidenceSource: EvidenceSource;
}

type Decision = { approved: true } | { approved: false; reason: string };

/** The skill list, the skills of each student and the evidence behind them (FR-09, FR-10.2). */
@Injectable()
export class SkillsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly auditService: AuditService,
    private readonly domainEvents: DomainEvents,
    private readonly filesService: FilesService,
  ) {}

  async listTaxonomy(): Promise<
    Array<{ id: string; name: string; skills: Array<{ id: string; name: string }> }>
  > {
    return sql(
      this.dataSource,
      `SELECT c.id, c.name, COALESCE(
         jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name) ORDER BY s.name)
           FILTER (WHERE s.id IS NOT NULL), '[]') AS skills
       FROM skill_categories c LEFT JOIN skills s ON s.category_id = c.id AND s.is_active
       WHERE c.is_active GROUP BY c.id ORDER BY c.name`,
    );
  }

  /** Also lists what is hidden, so an administrator can show it again. */
  async listTaxonomyForStaff(): Promise<
    Array<{
      id: string;
      name: string;
      isActive: boolean;
      skills: Array<{ id: string; name: string; isActive: boolean }>;
    }>
  > {
    return sql(
      this.dataSource,
      `SELECT c.id, c.name, c.is_active, COALESCE(
         jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'isActive', s.is_active)
           ORDER BY s.name) FILTER (WHERE s.id IS NOT NULL), '[]') AS skills
       FROM skill_categories c LEFT JOIN skills s ON s.category_id = c.id
       GROUP BY c.id ORDER BY c.name`,
    );
  }

  /** What a student sent for review: the latest certificate of each skill, and all proposals. */
  async listReviewsOfStudent(studentId: string) {
    const [certificates, proposals] = await Promise.all([
      sql<{ skillId: string; status: string; rejectionReason: string | null }>(
        this.dataSource,
        `SELECT DISTINCT ON (skill_id) skill_id, status, rejection_reason
         FROM skill_certificates WHERE student_id = $1
         ORDER BY skill_id, created_at DESC, id DESC`,
        [studentId],
      ),
      sql<{ id: string; name: string; status: string; rejectionReason: string | null }>(
        this.dataSource,
        `SELECT id, name, status, rejection_reason FROM skill_proposals
         WHERE student_id = $1 ORDER BY created_at DESC, id DESC LIMIT 20`,
        [studentId],
      ),
    ]);
    return { certificates, proposals };
  }

  async assertCategory(categoryId: string, manager?: EntityManager): Promise<void> {
    const exists = await (manager ?? this.dataSource.manager).existsBy(SkillCategory, {
      id: categoryId,
      isActive: true,
    });
    if (!exists) throw new BadRequestException('Choose a category from the skill list.');
  }

  async assertSkills(skillIds: string[], manager?: EntityManager): Promise<void> {
    const count = await (manager ?? this.dataSource.manager).countBy(Skill, {
      id: In(skillIds),
      isActive: true,
    });
    if (count !== new Set(skillIds).size) {
      throw new BadRequestException('Choose skills from the skill list.');
    }
  }

  async listForStudent(studentId: string): Promise<StudentSkillView[]> {
    return sql(
      this.dataSource,
      `SELECT ss.skill_id, s.name, s.category_id, ss.level, ss.evidence_source
       FROM student_skills ss JOIN skills s ON s.id = ss.skill_id
       WHERE ss.student_id = $1 ORDER BY s.name`,
      [studentId],
    );
  }

  async add(studentId: string, skillId: string, level: SkillLevel): Promise<StudentSkillView[]> {
    await this.assertSkills([skillId]);
    await inTransaction(this.dataSource, async (manager) => {
      await lockRow(manager, User, { id: studentId }, 'Account');
      const owned = await manager.findBy(StudentSkill, { studentId });
      if (owned.some((item) => item.skillId === skillId)) {
        throw new ConflictException('This skill is already on your profile.');
      }
      if (owned.length >= MAX_SKILLS) {
        throw new ConflictException(`A profile can have ${MAX_SKILLS} skills. Remove one first.`);
      }
      await manager.insert(StudentSkill, { studentId, skillId, level });
      await this.promoteFromContracts(manager, studentId);
    });
    this.domainEvents.signal('matching.changed', undefined);
    return this.listForStudent(studentId);
  }

  async updateLevel(
    studentId: string,
    skillId: string,
    level: SkillLevel,
  ): Promise<StudentSkillView[]> {
    const result = await this.dataSource
      .getRepository(StudentSkill)
      .update({ studentId, skillId }, { level });
    if (!result.affected) throw new NotFoundException('This skill is not on your profile.');
    this.domainEvents.signal('matching.changed', undefined);
    return this.listForStudent(studentId);
  }

  async remove(studentId: string, skillId: string): Promise<void> {
    const result = await this.dataSource.getRepository(StudentSkill).delete({ studentId, skillId });
    if (!result.affected) throw new NotFoundException('This skill is not on your profile.');
    this.domainEvents.signal('matching.changed', undefined);
  }

  /** Records stronger evidence. Weaker evidence never replaces it. */
  async promote(
    manager: EntityManager,
    studentId: string,
    skillId: string,
    evidence: EvidenceSource,
  ): Promise<void> {
    const weaker = EVIDENCE_SOURCES.slice(0, EVIDENCE_SOURCES.indexOf(evidence));
    await manager.update(
      StudentSkill,
      { studentId, skillId, evidenceSource: In(weaker) },
      { evidenceSource: evidence },
    );
  }

  /** Marks skills used in three completed contracts that were rated four or higher (FR-10.3). */
  async promoteFromContracts(manager: EntityManager, studentId: string): Promise<void> {
    await manager.query(
      `UPDATE student_skills ss SET evidence_source = 'CONTRACT_PROVEN'
       WHERE ss.student_id = $1 AND ss.evidence_source <> 'CONTRACT_PROVEN' AND (
         SELECT count(*) FROM contracts c
         JOIN job_skills js ON js.job_id = c.job_id AND js.skill_id = ss.skill_id
         JOIN reviews r ON r.contract_id = c.id AND r.reviewee_id = c.student_id
         WHERE c.student_id = ss.student_id AND c.status = 'COMPLETED'
           AND r.published_at IS NOT NULL AND r.hidden_at IS NULL AND r.rating >= $2
       ) >= $3`,
      [studentId, PROVEN_RATING, PROVEN_CONTRACTS],
    );
  }

  async createCategory(name: string, actor: Actor): Promise<SkillCategory> {
    return this.saveTaxonomy(actor, 'SKILL_CATEGORY_CREATED', 'skill_category', (manager) =>
      manager.getRepository(SkillCategory).save({ name, isActive: true }),
    );
  }

  async updateCategory(
    id: string,
    changes: { name?: string; isActive?: boolean },
    actor: Actor,
  ): Promise<SkillCategory> {
    return this.saveTaxonomy(actor, 'SKILL_CATEGORY_UPDATED', 'skill_category', async (manager) => {
      const category = await lockRow(manager, SkillCategory, { id }, 'Category');
      return manager.save(SkillCategory, { ...category, ...defined(changes) });
    });
  }

  async createSkill(input: { name: string; categoryId: string }, actor: Actor): Promise<Skill> {
    return this.saveTaxonomy(actor, 'SKILL_CREATED', 'skill', async (manager) => {
      await this.assertCategory(input.categoryId, manager);
      return manager.getRepository(Skill).save({ ...input, isActive: true });
    });
  }

  async updateSkill(
    id: string,
    changes: { name?: string; categoryId?: string; isActive?: boolean },
    actor: Actor,
  ): Promise<Skill> {
    return this.saveTaxonomy(actor, 'SKILL_UPDATED', 'skill', async (manager) => {
      if (changes.categoryId) await this.assertCategory(changes.categoryId, manager);
      const skill = await lockRow(manager, Skill, { id }, 'Skill');
      return manager.save(Skill, { ...skill, ...defined(changes) });
    });
  }

  async propose(
    studentId: string,
    input: { name: string; categoryId: string },
  ): Promise<SkillProposal> {
    await this.assertCategory(input.categoryId);
    const taken = await this.dataSource
      .getRepository(Skill)
      .createQueryBuilder('skill')
      .where('LOWER(skill.name) = LOWER(:name)', { name: input.name })
      .getExists();
    if (taken) throw new ConflictException('This skill is already in the list.');
    try {
      return await this.dataSource
        .getRepository(SkillProposal)
        .save({ studentId, ...input, status: 'PENDING' });
    } catch (error) {
      if (isDuplicateError(error)) {
        throw new ConflictException('You already proposed this skill. Wait for the review.');
      }
      throw error;
    }
  }

  async listProposals(page: CursorPageQueryDto): Promise<CursorPage<unknown>> {
    return this.listPending('skill_proposals', 'p.name, p.category_id', page);
  }

  async listCertificates(page: CursorPageQueryDto): Promise<CursorPage<unknown>> {
    return this.listPending(
      'skill_certificates',
      'p.skill_id, (SELECT name FROM skills WHERE id = p.skill_id) AS skill_name, p.file_id',
      page,
    );
  }

  async decideProposal(id: string, decision: Decision, actor: UserActor): Promise<void> {
    await this.translateDuplicate(async () =>
      inTransaction(this.dataSource, async (manager) => {
        const proposal = await lockRow(manager, SkillProposal, { id }, 'Proposal');
        await this.saveDecision(manager, SkillProposal, proposal, decision, actor);
        if (decision.approved) {
          await manager.insert(Skill, { name: proposal.name, categoryId: proposal.categoryId });
        }
        await this.afterDecision(manager, actor, decision, 'skill_proposal', proposal, {
          subject: 'skill proposal',
          name: proposal.name,
        });
      }),
    );
  }

  async uploadCertificate(
    studentId: string,
    skillId: string,
    document: UploadedContent | undefined,
  ): Promise<{ id: string; skillId: string; status: string }> {
    const owned = await this.dataSource
      .getRepository(StudentSkill)
      .existsBy({ studentId, skillId });
    if (!owned) throw new NotFoundException('Add this skill to your profile first.');
    const content = await this.filesService.storeDocument(document);
    try {
      return await inTransaction(this.dataSource, async (manager) => {
        const file = await this.filesService.record(manager, studentId, content);
        const saved = await manager
          .getRepository(SkillCertificate)
          .save({ studentId, skillId, fileId: file.id, status: 'PENDING' as const });
        return { id: saved.id, skillId, status: saved.status };
      });
    } catch (error) {
      await this.filesService.discard(content);
      if (isDuplicateError(error)) {
        throw new ConflictException('A certificate for this skill is already waiting for review.');
      }
      throw error;
    }
  }

  async decideCertificate(id: string, decision: Decision, actor: UserActor): Promise<void> {
    await inTransaction(this.dataSource, async (manager) => {
      const certificate = await lockRow(manager, SkillCertificate, { id }, 'Certificate');
      await this.saveDecision(manager, SkillCertificate, certificate, decision, actor);
      const { studentId, skillId } = certificate;
      if (decision.approved) {
        await this.promote(manager, studentId, skillId, 'CERTIFICATE_BACKED');
      }
      const skill = await manager.findOneByOrFail(Skill, { id: skillId });
      await this.afterDecision(manager, actor, decision, 'skill_certificate', certificate, {
        subject: 'certificate',
        name: skill.name,
      });
    });
  }

  private async saveDecision(
    manager: EntityManager,
    entity: typeof SkillProposal | typeof SkillCertificate,
    item: SkillProposal | SkillCertificate,
    decision: Decision,
    actor: UserActor,
  ): Promise<void> {
    if (item.status !== 'PENDING') {
      throw new ConflictException(`This item was already ${item.status.toLowerCase()}.`);
    }
    await manager.update(entity, item.id, {
      status: decision.approved ? 'APPROVED' : 'REJECTED',
      rejectionReason: decision.approved ? null : decision.reason,
      reviewedById: actor.id,
      reviewedAt: new Date(),
    });
  }

  private async afterDecision(
    manager: EntityManager,
    actor: UserActor,
    decision: Decision,
    entityType: string,
    item: { id: string; studentId: string },
    notice: { subject: string; name: string },
  ): Promise<void> {
    const status = decision.approved ? 'approved' : 'rejected';
    const reason = decision.approved ? null : decision.reason;
    await this.auditService.record(manager, actor, {
      action: `${entityType}_${status}`.toUpperCase(),
      entityType,
      entityId: item.id,
      before: { status: 'PENDING' },
      after: { status: status.toUpperCase(), reason },
    });
    await this.domainEvents.publish(manager, 'skill.reviewed', [item.studentId], {
      ...notice,
      decision: status,
      reason,
    });
  }

  private async listPending(
    table: 'skill_proposals' | 'skill_certificates',
    fields: string,
    page: CursorPageQueryDto,
  ): Promise<CursorPage<unknown>> {
    return sqlPage(
      this.dataSource,
      {
        fields: `p.id, p.student_id, u.full_name AS student_name, ${fields}, p.status, p.created_at`,
        from: `${table} p JOIN users u ON u.id = p.student_id`,
        where: ["p.status = 'PENDING'"],
        params: new SqlParams(),
        at: 'p.created_at',
        id: 'p.id',
        order: 'ASC',
      },
      page,
    );
  }

  private async saveTaxonomy<T extends { id: string; name: string; isActive: boolean }>(
    actor: Actor,
    action: string,
    entityType: string,
    save: (manager: EntityManager) => Promise<T>,
  ): Promise<T> {
    const saved = await this.translateDuplicate(() =>
      inTransaction(this.dataSource, async (manager) => {
        const item = await save(manager);
        await this.auditService.record(manager, actor, {
          action,
          entityType,
          entityId: item.id,
          after: { name: item.name, isActive: item.isActive },
        });
        return item;
      }),
    );
    this.domainEvents.signal('matching.changed', undefined);
    return saved;
  }

  private async translateDuplicate<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (error) {
      if (isDuplicateError(error)) throw new ConflictException('This name is already in the list.');
      throw error;
    }
  }
}

function defined<T extends object>(changes: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(changes).filter(([, value]) => value !== undefined),
  ) as Partial<T>;
}
