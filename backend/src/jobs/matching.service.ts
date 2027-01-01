import { ConflictException, ForbiddenException, Injectable, OnModuleInit } from '@nestjs/common';
import { DataSource } from 'typeorm';

import { sql, SqlParams } from '@/common/database/sql';
import { inTransaction } from '@/common/database/transaction';
import { Role } from '@/common/enums/role.enum';
import { CursorPage } from '@/common/pagination/cursor-page';
import { decodeKeyset, encodeKeyset } from '@/common/pagination/keyset';
import { UserActor } from '@/common/types/actor.type';
import { isDuplicateError } from '@/common/utils/database-errors';
import { MINUTE_MS } from '@/common/utils/dates';
import { JobInvitation, JobSkill } from '@/database/entities/marketplace.entities';
import { SearchJobsDto } from '@/jobs/jobs.dto';
import { JobsService, JobView, OPEN_JOB_SQL } from '@/jobs/jobs.service';
import { MatchJob, MatchResult, MatchStudent, scoreMatch } from '@/jobs/match-score';
import { DomainEvents } from '@/platform/domain-events.service';
import { BlocksService } from '@/profiles/blocks.service';
import { EligibilityService } from '@/wellbeing/eligibility.service';

const CACHE_MS = 10 * MINUTE_MS;
const MAX_CANDIDATES = 1000;
const MAX_JOBS = 500;
const MAX_RESULTS = 50;
const MATCH_SORT = 'match_score';

interface Candidate extends MatchStudent {
  studentId: string;
  displayName: string;
  universityName: string | null;
  completedContractCount: number;
}

type RankedStudent = Omit<Candidate, 'skillIds' | 'lastActiveAt' | 'typicalBidPoisha'> &
  MatchResult;

const STUDENT_FIELDS = `
  sp.rating_average, sp.rating_count, sp.availability_status, u.last_login_at AS last_active_at,
  COALESCE((SELECT array_agg(ss.skill_id) FROM student_skills ss WHERE ss.student_id = u.id),
    '{}') AS skill_ids,
  (SELECT avg(pb.amount_poisha) FROM bids pb WHERE pb.student_id = u.id) AS typical_bid_poisha`;

/** Ranks students for a job, and jobs for a student (FR-14). */
@Injectable()
export class MatchingService implements OnModuleInit {
  private readonly cache = new Map<string, { expiresAt: number; students: RankedStudent[] }>();

  constructor(
    private readonly dataSource: DataSource,
    private readonly jobsService: JobsService,
    private readonly eligibilityService: EligibilityService,
    private readonly blocksService: BlocksService,
    private readonly domainEvents: DomainEvents,
  ) {}

  onModuleInit(): void {
    this.domainEvents.onSignal('matching.changed', () => this.cache.clear());
  }

  async recommendStudents(actor: UserActor, jobId: string, limit: number) {
    const job = await this.jobsService.get(jobId, actor);
    if (job.clientId !== actor.id) {
      throw new ForbiddenException('Only the job owner can see recommended students.');
    }
    if (job.status !== 'OPEN') {
      throw new ConflictException('Recommendations are available while the job is open.');
    }
    const ranked = (await this.rankStudents(job)).slice(0, limit);
    const invited = await this.dataSource.getRepository(JobInvitation).findBy({ jobId });
    return {
      data: ranked.map((student) => ({
        ...student,
        isInvited: invited.some((item) => item.studentId === student.studentId),
      })),
      meta: {
        guidance:
          ranked.length === 0
            ? 'No student matches yet. Check the required skills, or try again later.'
            : null,
      },
    };
  }

  async recommendJobs(actor: UserActor, limit: number) {
    const problem = await this.eligibilityService.findProblem(actor.id);
    if (problem) return { data: [], meta: { guidance: problem } };
    const ranked = (await this.rankJobs(actor.id, {}, true)).slice(0, limit);
    return {
      data: await this.withScores(ranked),
      meta: {
        guidance:
          ranked.length === 0
            ? 'No open job matches yet. Add more skills to your profile to see recommendations.'
            : null,
      },
    };
  }

  /** The public search, ordered by how well each job fits the signed-in student. */
  async searchByScore(
    actor: UserActor | null,
    filter: SearchJobsDto,
  ): Promise<CursorPage<JobView>> {
    if (actor?.role !== Role.STUDENT) {
      throw new ForbiddenException('Sign in as a student to sort by match score.');
    }
    const ranked = await this.rankJobs(actor.id, filter, false);
    const from = filter.cursor ? decodeKeyset(filter.cursor, MATCH_SORT) : null;
    const remaining = from
      ? ranked.filter(
          (item) => item.score < from.value || (item.score === from.value && item.id > from.id),
        )
      : ranked;
    const page = remaining.slice(0, filter.limit);
    const last = page[page.length - 1];
    const hasMore = remaining.length > page.length;
    return {
      data: (await this.withScores(page)) as unknown as JobView[],
      meta: {
        hasMore,
        nextCursor:
          hasMore && last
            ? encodeKeyset({ sort: MATCH_SORT, value: last.score, id: last.id })
            : null,
      },
    };
  }

  /** An invitation only sends a notification. The student still needs to be allowed to bid. */
  async invite(actor: UserActor, jobId: string, studentId: string): Promise<{ id: string }> {
    try {
      return await inTransaction(this.dataSource, async (manager) => {
        const job = await this.jobsService.lockOwned(manager, jobId, actor);
        if (job.status !== 'OPEN') {
          throw new ConflictException('Students can be invited only while the job is open.');
        }
        const isUnavailable =
          (await this.blocksService.isBlocked(actor.id, studentId, manager)) ||
          (await this.eligibilityService.findProblem(studentId, manager)) !== null;
        if (isUnavailable) throw new ConflictException('This student cannot be invited right now.');
        const saved = await manager.getRepository(JobInvitation).save({ jobId, studentId });
        await this.domainEvents.publish(manager, 'job.invitation', [studentId], {
          jobId,
          jobTitle: job.title,
        });
        return { id: saved.id };
      });
    } catch (error) {
      if (isDuplicateError(error)) {
        throw new ConflictException('You already invited this student to this job.');
      }
      throw error;
    }
  }

  private async rankStudents(job: JobView): Promise<RankedStudent[]> {
    const cached = this.cache.get(job.id);
    if (cached && cached.expiresAt > Date.now()) return cached.students;

    const target = await this.toMatchJob(job);
    const params = new SqlParams();
    const { isVerified, isStudying, isBelowCap } = await this.eligibilityService.conditions(params);
    const clientId = params.add(job.clientId);
    const skillIds = params.add(target.skills.map((skill) => skill.skillId));
    const candidates = await sql<Candidate>(
      this.dataSource,
      `SELECT u.id AS student_id, u.full_name AS display_name, un.name AS university_name,
              sp.completed_contract_count, ${STUDENT_FIELDS}
       FROM users u JOIN student_profiles sp ON sp.user_id = u.id
       LEFT JOIN universities un ON un.id = sp.university_id
       WHERE ${isVerified} AND NOT ${isStudying} AND ${isBelowCap}
         AND NOT EXISTS (SELECT 1 FROM user_blocks ub
           WHERE (ub.blocker_id, ub.blocked_id) IN ((u.id, ${clientId}), (${clientId}, u.id)))
       ORDER BY (SELECT count(*) FROM student_skills ms
         WHERE ms.student_id = u.id AND ms.skill_id = ANY(${skillIds}::varchar[])) DESC, u.id
       LIMIT ${params.add(MAX_CANDIDATES)}`,
      params.values,
    );
    const students = candidates
      .map(({ skillIds: owned, lastActiveAt, typicalBidPoisha, ...student }) => ({
        ...student,
        ...scoreMatch(target, { ...student, skillIds: owned, lastActiveAt, typicalBidPoisha }),
      }))
      .sort((a, b) => b.score - a.score || a.studentId.localeCompare(b.studentId))
      .slice(0, MAX_RESULTS);
    this.cache.set(job.id, { expiresAt: Date.now() + CACHE_MS, students });
    return students;
  }

  private async rankJobs(
    studentId: string,
    filter: Partial<SearchJobsDto>,
    onlyNew: boolean,
  ): Promise<Array<MatchResult & { id: string }>> {
    const [student] = await sql<MatchStudent>(
      this.dataSource,
      `SELECT ${STUDENT_FIELDS} FROM users u JOIN student_profiles sp ON sp.user_id = u.id
       WHERE u.id = $1`,
      [studentId],
    );
    if (!student) return [];

    const params = new SqlParams();
    const where = onlyNew ? [OPEN_JOB_SQL] : this.jobsService.searchConditions(filter, params);
    const id = params.add(studentId);
    if (onlyNew) {
      where.push(`NOT EXISTS (SELECT 1 FROM user_blocks ub
          WHERE (ub.blocker_id, ub.blocked_id) IN ((${id}, j.client_id), (j.client_id, ${id})))`);
      where.push(`NOT EXISTS (SELECT 1 FROM bids ob WHERE ob.job_id = j.id AND ob.student_id = ${id}
          AND ob.status IN ('ACTIVE', 'STANDBY', 'AWARDED'))`);
    }
    const jobs = await sql<MatchJob & { id: string }>(
      this.dataSource,
      // Chooses the jobs first, so skills are loaded only for these and not for every open job.
      `SELECT top.id, top.budget_min_poisha, top.budget_max_poisha,
              (SELECT COALESCE(jsonb_agg(jsonb_build_object('skillId', js.skill_id,
                  'weight', js.weight)), '[]')
                FROM job_skills js WHERE js.job_id = top.id) AS skills
       FROM (
         SELECT j.id, j.budget_min_poisha, j.budget_max_poisha
         FROM jobs j JOIN client_profiles cp ON cp.user_id = j.client_id
         LEFT JOIN (
           SELECT hs.job_id, count(*) AS shared FROM job_skills hs
           JOIN student_skills ss ON ss.skill_id = hs.skill_id AND ss.student_id = ${id}
           GROUP BY hs.job_id
         ) hit ON hit.job_id = j.id
         WHERE ${where.join(' AND ')}
         ORDER BY COALESCE(hit.shared, 0) DESC, j.published_at DESC, j.id
         LIMIT ${params.add(MAX_JOBS)}
       ) top`,
      params.values,
    );
    return jobs
      .map(({ id: jobId, ...job }) => ({ id: jobId, ...scoreMatch(job, student) }))
      .sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : 1));
  }

  private async withScores(ranked: Array<MatchResult & { id: string }>) {
    const jobs = await this.jobsService.getViews(ranked.map((item) => item.id));
    return jobs.map((job) => {
      const match = ranked.find((item) => item.id === job.id) as MatchResult;
      return { ...job, matchScore: match.score, matchReasons: match.reasons };
    });
  }

  private async toMatchJob(job: JobView): Promise<MatchJob> {
    const skills = await this.dataSource.getRepository(JobSkill).findBy({ jobId: job.id });
    return {
      skills,
      budgetMinPoisha: job.budgetMinPoisha as number,
      budgetMaxPoisha: job.budgetMaxPoisha as number,
    };
  }
}
