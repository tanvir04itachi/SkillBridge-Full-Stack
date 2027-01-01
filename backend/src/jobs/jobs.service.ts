import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { DataSource, EntityManager, LessThanOrEqual, In } from 'typeorm';

import { lockRow, sql, sqlOne, sqlPage, SqlParams } from '@/common/database/sql';
import { inTransaction } from '@/common/database/transaction';
import { UserStatus } from '@/common/enums/user-status.enum';
import { CursorPage, CursorPageQueryDto } from '@/common/pagination/cursor-page';
import { decodeKeyset, encodeKeyset } from '@/common/pagination/keyset';
import { Actor, isStaff, SYSTEM_ACTOR, UserActor } from '@/common/types/actor.type';
import { assertMove, JobStatus } from '@/contracts/states';
import { Job, JobAttachment, JobSkill } from '@/database/entities/marketplace.entities';
import { ContentReport } from '@/database/entities/trust.entities';
import { User } from '@/database/entities/user.entity';
import { ATTACHMENT_LIMITS, FilesService, UploadedContent } from '@/files/files.service';
import { BidsService } from '@/jobs/bids.service';
import { findProhibitedPhrases } from '@/jobs/content-screen';
import { CreateJobDto, JobSort, SearchJobsDto, UpdateJobDto } from '@/jobs/jobs.dto';
import { DomainEvents } from '@/platform/domain-events.service';
import { SettingsService } from '@/platform/settings.service';
import { SkillsService } from '@/skills/skills.service';

const MAX_ATTACHMENTS = 5;

export interface JobView {
  id: string;
  clientId: string;
  title: string;
  status: JobStatus;
  publishedAt: Date | null;
  deadlineAt: Date | null;
  budgetMaxPoisha: number | null;
  isHidden: boolean;
  moderationStatus?: string | null;
  [field: string]: unknown;
}

const VIEW_FIELDS = `
  j.id, j.client_id, j.title, j.description, j.category_id, cat.name AS category_name,
  j.budget_min_poisha, j.budget_max_poisha, 'BDT' AS currency, j.deadline_at, j.status,
  j.moderation_status, (j.hidden_at IS NOT NULL) AS is_hidden, j.published_at, j.created_at,
  (SELECT COALESCE(jsonb_agg(jsonb_build_object('skillId', s.id, 'name', s.name,
      'weight', js.weight) ORDER BY js.weight DESC, s.name), '[]')
    FROM job_skills js JOIN skills s ON s.id = js.skill_id WHERE js.job_id = j.id) AS skills,
  (SELECT COALESCE(jsonb_agg(jsonb_build_object('fileId', f.id, 'name', f.original_name,
      'sizeBytes', f.size_bytes)), '[]')
    FROM job_attachments ja JOIN files f ON f.id = ja.file_id
    WHERE ja.job_id = j.id AND f.deleted_at IS NULL) AS attachments,
  (SELECT count(*) FROM bids b WHERE b.job_id = j.id
    AND b.status IN ('ACTIVE', 'STANDBY', 'AWARDED')) AS bid_count,
  jsonb_build_object('id', cp.user_id, 'organizationName', cp.organization_name,
    'ratingAverage', cp.rating_average, 'ratingCount', cp.rating_count,
    'trustLabel', 'EMAIL_CONFIRMED') AS client`;
const VIEW_FROM = `jobs j JOIN client_profiles cp ON cp.user_id = j.client_id
  LEFT JOIN skill_categories cat ON cat.id = j.category_id`;
/** Jobs that anyone can find: published, not hidden, not expired, and from an active client. */
export const OPEN_JOB_SQL = `j.status = 'OPEN' AND j.hidden_at IS NULL AND j.deadline_at > now()
  AND EXISTS (SELECT 1 FROM users cu WHERE cu.id = j.client_id AND cu.status = 'ACTIVE')`;

const SORTS: Record<
  Exclude<JobSort, 'match_score'>,
  { column: string; order: 'ASC' | 'DESC'; isDate: boolean; value: (job: JobView) => number }
> = {
  newest: {
    column: 'j.published_at',
    order: 'DESC',
    isDate: true,
    value: (job) => (job.publishedAt as Date).getTime(),
  },
  budget_desc: {
    column: 'j.budget_max_poisha',
    order: 'DESC',
    isDate: false,
    value: (job) => job.budgetMaxPoisha as number,
  },
  deadline: {
    column: 'j.deadline_at',
    order: 'ASC',
    isDate: true,
    value: (job) => (job.deadlineAt as Date).getTime(),
  },
};

@Injectable()
export class JobsService {
  private readonly logger = new Logger(JobsService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly settingsService: SettingsService,
    private readonly skillsService: SkillsService,
    private readonly bidsService: BidsService,
    private readonly filesService: FilesService,
    private readonly domainEvents: DomainEvents,
  ) {}

  /** Saves a draft. Missing fields are checked only when the job is published. */
  async create(actor: UserActor, dto: CreateJobDto): Promise<JobView> {
    const id = await inTransaction(this.dataSource, async (manager) => {
      const client = await manager.findOneByOrFail(User, { id: actor.id });
      if (client.status !== UserStatus.ACTIVE) {
        throw new ForbiddenException('Confirm your e-mail address before posting a job.');
      }
      const job = await manager.getRepository(Job).save({ clientId: actor.id, title: dto.title });
      await this.applyChanges(manager, { ...job, status: 'DRAFT' } as Job, dto);
      return job.id;
    });
    return this.getView(id);
  }

  async update(actor: UserActor, jobId: string, dto: UpdateJobDto): Promise<JobView> {
    await inTransaction(this.dataSource, async (manager) => {
      const job = await this.lockOwned(manager, jobId, actor);
      await this.assertEditable(manager, job);
      await this.applyChanges(manager, job, dto);
      if (job.status === 'OPEN') {
        const updated = await manager.findOneByOrFail(Job, { id: jobId });
        const settings = await this.settingsService.get(manager);
        await this.assertComplete(manager, updated, settings.minJobBudgetPoisha);
        const matches = this.screen(updated, settings.prohibitedPhrases);
        if (matches.length > 0) {
          throw new UnprocessableEntityException(
            `This text needs a moderator check because of: ${matches.join(', ')}. ` +
              'Change the text, or cancel this job and publish a new one.',
          );
        }
      }
    });
    this.domainEvents.signal('matching.changed', undefined);
    return this.getView(jobId);
  }

  /** Publishes a draft, or sends it to moderation when its text matches the prohibited list. */
  async publish(actor: UserActor, jobId: string): Promise<JobView> {
    await inTransaction(this.dataSource, async (manager) => {
      const job = await this.lockOwned(manager, jobId, actor);
      assertMove('job', job.status, 'OPEN');
      if (job.status !== 'DRAFT') throw new ConflictException('Only a draft can be published.');
      if (job.moderationStatus === 'PENDING') {
        throw new ConflictException('A moderator is still checking this job.');
      }
      const settings = await this.settingsService.get(manager);
      await this.assertComplete(manager, job, settings.minJobBudgetPoisha);
      await manager.update(Job, jobId, { integrityConfirmedAt: new Date() });

      const matches = this.screen(job, settings.prohibitedPhrases);
      if (matches.length > 0 && job.moderationStatus !== 'APPROVED') {
        await manager.update(Job, jobId, { moderationStatus: 'PENDING' });
        await manager.insert(ContentReport, {
          reporterId: null,
          targetType: 'JOB',
          targetId: jobId,
          ownerId: job.clientId,
          reason: 'PROHIBITED_CONTENT',
          details: `Matched: ${matches.join(', ')}`.slice(0, 2000),
        });
        return;
      }
      await this.open(manager, job);
    });
    this.domainEvents.signal('matching.changed', undefined);
    return this.getView(jobId);
  }

  /** Applies a moderator's decision to a job that was waiting for a content check. */
  async finishScreening(
    manager: EntityManager,
    jobId: string,
    approved: boolean,
    reason: string,
  ): Promise<void> {
    const job = await lockRow(manager, Job, { id: jobId }, 'Job');
    if (job.status !== 'DRAFT' || job.moderationStatus !== 'PENDING') return;
    const recipients = [job.clientId];
    await manager.update(Job, jobId, { moderationStatus: approved ? 'APPROVED' : 'REJECTED' });
    if (!approved) {
      await this.domainEvents.publish(manager, 'job.refused', recipients, {
        jobId,
        jobTitle: job.title,
        reason,
      });
      return;
    }
    try {
      const settings = await this.settingsService.get(manager);
      await this.assertComplete(manager, job, settings.minJobBudgetPoisha);
      await this.open(manager, job);
      await this.domainEvents.publish(manager, 'job.published', recipients, {
        jobId,
        jobTitle: job.title,
      });
    } catch (error) {
      if (!(error instanceof BadRequestException || error instanceof ConflictException))
        throw error;
      // The text is approved, but something else, such as the deadline, needs the client.
      await this.domainEvents.publish(manager, 'job.refused', recipients, {
        jobId,
        jobTitle: job.title,
        reason: `The text was approved, but the job cannot be published yet. ${error.message}`,
      });
    }
  }

  async closeBidding(actor: UserActor, jobId: string): Promise<JobView> {
    await inTransaction(this.dataSource, async (manager) => {
      const job = await this.lockOwned(manager, jobId, actor);
      await this.move(manager, job, 'BIDDING_CLOSED');
    });
    return this.getView(jobId);
  }

  async cancel(actor: UserActor, jobId: string): Promise<JobView> {
    await inTransaction(this.dataSource, async (manager) => {
      const job = await this.lockOwned(manager, jobId, actor);
      if (job.status === 'AWARDED') {
        throw new ConflictException(
          'This job has a contract. Cancel the contract, or raise a dispute if it is funded.',
        );
      }
      await this.cancelLocked(manager, job);
    });
    return this.getView(jobId);
  }

  /** Cancels every job without a contract when the client's account is deleted. */
  async cancelAllForClient(manager: EntityManager, clientId: string): Promise<void> {
    const jobs = await manager.find(Job, {
      where: { clientId, status: In(['DRAFT', 'OPEN', 'BIDDING_CLOSED']) },
      lock: { mode: 'pessimistic_write' },
    });
    for (const job of jobs) await this.cancelLocked(manager, job);
  }

  async addAttachment(actor: UserActor, jobId: string, files: UploadedContent[]): Promise<JobView> {
    if (files.length === 0) throw new BadRequestException('Attach a file in the "files" field.');
    await this.filesService.withUploads(files, ATTACHMENT_LIMITS, (stored) =>
      inTransaction(this.dataSource, async (manager) => {
        const job = await this.lockOwned(manager, jobId, actor);
        await this.assertEditable(manager, job);
        if ((await manager.countBy(JobAttachment, { jobId })) >= MAX_ATTACHMENTS) {
          throw new ConflictException(`A job can have ${MAX_ATTACHMENTS} attachments.`);
        }
        const file = await this.filesService.record(manager, actor.id, stored[0]);
        await manager.insert(JobAttachment, { jobId, fileId: file.id });
      }),
    );
    return this.getView(jobId);
  }

  /** Drafts, refused and hidden jobs are visible only to their owner and to staff. */
  async get(jobId: string, viewer: UserActor | null): Promise<JobView> {
    const job = await this.getView(jobId);
    const isPrivileged = viewer !== null && (viewer.id === job.clientId || isStaff(viewer));
    if (!isPrivileged && (job.isHidden || !job.publishedAt)) {
      throw new NotFoundException('Job not found.');
    }
    if (isPrivileged) return job;
    const { moderationStatus: _moderation, isHidden: _hidden, ...visible } = job;
    return visible as JobView;
  }

  async listOwn(
    clientId: string,
    status: JobStatus | undefined,
    page: CursorPageQueryDto,
  ): Promise<CursorPage<JobView>> {
    const params = new SqlParams();
    const where = [`j.client_id = ${params.add(clientId)}`];
    if (status) where.push(`j.status = ${params.add(status)}`);
    return sqlPage<JobView>(
      this.dataSource,
      { fields: VIEW_FIELDS, from: VIEW_FROM, where, params, at: 'j.created_at', id: 'j.id' },
      page,
    );
  }

  async search(filter: SearchJobsDto): Promise<CursorPage<JobView>> {
    const { sort, cursor, limit } = filter;
    if (sort === 'match_score') throw new BadRequestException('Sign in to sort by match score.');
    const { column, order, isDate, value } = SORTS[sort];
    const params = new SqlParams();
    const where = this.searchConditions(filter, params);
    if (cursor) {
      const position = decodeKeyset(cursor, sort);
      const bound = params.add(isDate ? new Date(position.value) : position.value);
      where.push(
        `(${column}, j.id) ${order === 'DESC' ? '<' : '>'} (${bound}, ${params.add(position.id)})`,
      );
    }
    const rows = await sql<JobView>(
      this.dataSource,
      `SELECT ${VIEW_FIELDS} FROM ${VIEW_FROM} WHERE ${where.join(' AND ')}
       ORDER BY ${column} ${order}, j.id ${order} LIMIT ${params.add(limit + 1)}`,
      params.values,
    );
    const data = rows.slice(0, limit);
    const last = data[data.length - 1];
    const hasMore = rows.length > limit;
    return {
      data: data.map(withoutModeration),
      meta: {
        hasMore,
        nextCursor:
          hasMore && last ? encodeKeyset({ sort, value: value(last), id: last.id }) : null,
      },
    };
  }

  /** Conditions for the public search, shared with the match-score order. */
  searchConditions(filter: Partial<SearchJobsDto>, params: SqlParams): string[] {
    const where = [OPEN_JOB_SQL];
    if (filter.q) {
      const text = params.add(filter.q);
      // Full-text search finds word forms; trigram similarity tolerates small spelling mistakes.
      where.push(
        `(j.search_vector @@ websearch_to_tsquery('english', ${text}) OR ${text} <% j.title)`,
      );
    }
    if (filter.category) where.push(`j.category_id = ${params.add(filter.category)}`);
    if (filter.skillId) {
      where.push(`EXISTS (SELECT 1 FROM job_skills fs WHERE fs.job_id = j.id
        AND fs.skill_id = ${params.add(filter.skillId)})`);
    }
    if (filter.minBudget) where.push(`j.budget_max_poisha >= ${params.add(filter.minBudget)}`);
    if (filter.maxBudget) where.push(`j.budget_min_poisha <= ${params.add(filter.maxBudget)}`);
    if (filter.deadlineBefore) {
      where.push(`j.deadline_at <= ${params.add(new Date(filter.deadlineBefore))}`);
    }
    if (filter.clientRatingMin) {
      where.push(`cp.rating_average >= ${params.add(filter.clientRatingMin)}`);
    }
    return where;
  }

  /** Loads views in the order of the given IDs. */
  async getViews(ids: string[]): Promise<JobView[]> {
    if (ids.length === 0) return [];
    const rows = await sql<JobView>(
      this.dataSource,
      `SELECT ${VIEW_FIELDS} FROM ${VIEW_FROM} WHERE j.id = ANY($1::varchar[])`,
      [ids],
    );
    return ids.flatMap((id) => rows.find((row) => row.id === id) ?? []).map(withoutModeration);
  }

  /** Expires jobs whose deadline passed without an award, and tells the client (FR-13.2). */
  async expireDue(): Promise<number> {
    const due = await this.dataSource.getRepository(Job).find({
      select: { id: true },
      where: { status: In(['OPEN', 'BIDDING_CLOSED']), deadlineAt: LessThanOrEqual(new Date()) },
      order: { deadlineAt: 'ASC' },
      take: 200,
    });
    let expired = 0;
    for (const { id } of due) {
      try {
        await inTransaction(this.dataSource, async (manager) => {
          const job = await lockRow(manager, Job, { id }, 'Job');
          if (!['OPEN', 'BIDDING_CLOSED'].includes(job.status)) return;
          if ((job.deadlineAt as Date) > new Date()) return;
          await this.move(manager, job, 'EXPIRED');
          await this.bidsService.rejectLive(manager, job);
          await this.domainEvents.publish(manager, 'job.expired', [job.clientId], {
            jobId: id,
            jobTitle: job.title,
          });
          expired += 1;
        });
      } catch (error) {
        this.logger.error(`Could not expire job ${id}.`, (error as Error).stack);
      }
    }
    return expired;
  }

  async lockOwned(manager: EntityManager, jobId: string, actor: Actor): Promise<Job> {
    const job = await lockRow(manager, Job, { id: jobId }, 'Job');
    if (job.clientId !== actor.id) throw new NotFoundException('Job not found.');
    return job;
  }

  /** The only way a job changes state: every change is checked against the state table. */
  async move(manager: EntityManager, job: Job, to: JobStatus): Promise<void> {
    assertMove('job', job.status, to);
    await manager.update(Job, job.id, { status: to, updatedAt: new Date() });
    job.status = to;
  }

  private async cancelLocked(manager: EntityManager, job: Job): Promise<void> {
    await this.move(manager, job, 'CANCELLED');
    await this.bidsService.rejectLive(manager, job);
    await manager.update(
      ContentReport,
      { targetType: 'JOB', targetId: job.id, reason: 'PROHIBITED_CONTENT', status: 'OPEN' },
      {
        status: 'DISMISSED',
        resolution: 'The client cancelled the job.',
        resolvedById: SYSTEM_ACTOR.id,
        resolvedAt: new Date(),
      },
    );
  }

  private async open(manager: EntityManager, job: Job): Promise<void> {
    const client = await lockRow(manager, User, { id: job.clientId }, 'Account');
    if (client.status !== UserStatus.ACTIVE) {
      throw new ConflictException(`The client account is ${client.status}.`);
    }
    const { maxOpenJobs } = await this.settingsService.get(manager);
    const openJobs = await manager.countBy(Job, { clientId: job.clientId, status: 'OPEN' });
    if (openJobs >= maxOpenJobs) {
      throw new ConflictException(`You can have ${maxOpenJobs} open jobs. Close one first.`);
    }
    await manager.update(Job, job.id, {
      publishedAt: new Date(),
      integrityConfirmedAt: job.integrityConfirmedAt ?? new Date(),
    });
    await this.move(manager, job, 'OPEN');
  }

  private async assertEditable(manager: EntityManager, job: Job): Promise<void> {
    if (job.moderationStatus === 'PENDING') {
      throw new ConflictException('A moderator is checking this job. Edit it after the decision.');
    }
    const isEditable =
      job.status === 'DRAFT' ||
      (job.status === 'OPEN' && !(await this.bidsService.hasBids(manager, job.id)));
    if (!isEditable) {
      throw new ConflictException('A job can be edited only as a draft, or while it has no bids.');
    }
  }

  private async applyChanges(manager: EntityManager, job: Job, dto: UpdateJobDto): Promise<void> {
    const { skills, currency: _currency, deadlineAt, ...fields } = dto;
    if (fields.categoryId) await this.skillsService.assertCategory(fields.categoryId, manager);
    const min = fields.budgetMinPoisha ?? job.budgetMinPoisha;
    const max = fields.budgetMaxPoisha ?? job.budgetMaxPoisha;
    if (min && max && max < min) {
      throw new BadRequestException('The maximum budget must not be lower than the minimum.');
    }
    await manager.update(Job, job.id, {
      ...fields,
      ...(deadlineAt ? { deadlineAt: new Date(deadlineAt) } : {}),
      // Changed text must be checked again.
      ...(fields.title || fields.description ? { moderationStatus: null } : {}),
      updatedAt: new Date(),
    });
    if (skills) {
      const ids = skills.map((skill) => skill.skillId);
      await this.skillsService.assertSkills(ids, manager);
      await manager.delete(JobSkill, { jobId: job.id });
      await manager.insert(
        JobSkill,
        skills.map(({ skillId, weight }) => ({ jobId: job.id, skillId, weight: weight ?? 1 })),
      );
    }
  }

  private async assertComplete(
    manager: EntityManager,
    job: Job,
    minBudgetPoisha: number,
  ): Promise<void> {
    const missing = Object.entries({
      description: job.description,
      categoryId: job.categoryId,
      budgetMinPoisha: job.budgetMinPoisha,
      budgetMaxPoisha: job.budgetMaxPoisha,
      deadlineAt: job.deadlineAt,
      skills: await manager.countBy(JobSkill, { jobId: job.id }),
    })
      .filter(([, value]) => !value)
      .map(([field]) => ({ field, message: `${field} is required before publishing.` }));
    if (missing.length > 0) {
      throw new BadRequestException({
        type: 'https://skillbridge.local/problems/validation-error',
        title: 'Validation failed',
        message: 'Complete the job before publishing it.',
        errors: missing,
      });
    }
    if ((job.budgetMinPoisha as number) < minBudgetPoisha) {
      throw new BadRequestException(`The minimum budget is BDT ${minBudgetPoisha / 100}.`);
    }
    if ((job.deadlineAt as Date) <= new Date()) {
      throw new BadRequestException('The deadline must be in the future.');
    }
  }

  private screen(job: Job, phrases: string[]): string[] {
    return findProhibitedPhrases(`${job.title}\n${job.description ?? ''}`, phrases);
  }

  private async getView(jobId: string): Promise<JobView> {
    const job = await sqlOne<JobView>(
      this.dataSource,
      `SELECT ${VIEW_FIELDS} FROM ${VIEW_FROM} WHERE j.id = $1`,
      [jobId],
    );
    if (!job) throw new NotFoundException('Job not found.');
    return job;
  }
}

function withoutModeration({
  moderationStatus: _moderation,
  isHidden: _hidden,
  ...job
}: JobView): JobView {
  return job as JobView;
}
