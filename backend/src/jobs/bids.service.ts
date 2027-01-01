import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager, In } from 'typeorm';

import { lockRow, sql, sqlOne, sqlPage, SqlParams } from '@/common/database/sql';
import { inTransaction } from '@/common/database/transaction';
import { CursorPage, CursorPageQueryDto } from '@/common/pagination/cursor-page';
import { isStaff, UserActor } from '@/common/types/actor.type';
import { isDuplicateError } from '@/common/utils/database-errors';
import { addMs, DAY_MS } from '@/common/utils/dates';
import { assertMove, BidStatus } from '@/contracts/states';
import { Bid, Job } from '@/database/entities/marketplace.entities';
import { Conversation, ConversationParticipant } from '@/database/entities/trust.entities';
import { User } from '@/database/entities/user.entity';
import { CreateBidDto } from '@/jobs/jobs.dto';
import { DomainEvents } from '@/platform/domain-events.service';
import { SettingsService } from '@/platform/settings.service';
import { BlocksService } from '@/profiles/blocks.service';
import { EligibilityService } from '@/wellbeing/eligibility.service';

const LIVE: BidStatus[] = ['ACTIVE', 'STANDBY'];

export interface BidView {
  id: string;
  jobId: string;
  studentId: string;
  clientId: string;
  status: BidStatus;
  [field: string]: unknown;
}

const VIEW_FIELDS = `
  b.id, b.job_id, j.title AS job_title, j.status AS job_status, j.client_id, b.student_id,
  b.amount_poisha, b.delivery_days, b.proposal, b.status, b.created_at,
  (SELECT cv.id FROM conversations cv WHERE cv.bid_id = b.id) AS conversation_id,
  jsonb_build_object('id', u.id, 'displayName', u.full_name, 'universityName', un.name,
    'ratingAverage', sp.rating_average, 'ratingCount', sp.rating_count,
    'completedContractCount', sp.completed_contract_count,
    'withdrawnContractCount', sp.withdrawn_contract_count,
    'missedDeadlineCount', sp.missed_deadline_count) AS student`;
const VIEW_FROM = `bids b JOIN jobs j ON j.id = b.job_id JOIN users u ON u.id = b.student_id
  JOIN student_profiles sp ON sp.user_id = b.student_id
  LEFT JOIN universities un ON un.id = sp.university_id`;

@Injectable()
export class BidsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly settingsService: SettingsService,
    private readonly eligibilityService: EligibilityService,
    private readonly blocksService: BlocksService,
    private readonly domainEvents: DomainEvents,
  ) {}

  /** Places a bid and opens its private conversation (FR-15, FR-30.6). */
  async create(actor: UserActor, jobId: string, dto: CreateBidDto): Promise<BidView> {
    let bidId: string;
    try {
      bidId = await inTransaction(this.dataSource, async (manager) => {
        const job = await lockRow(manager, Job, { id: jobId }, 'Job');
        await lockRow(manager, User, { id: actor.id }, 'Account');
        await this.assertAccepting(manager, job);
        await this.assertAllowed(manager, job, actor.id, dto);

        const { maxLiveBids } = await this.settingsService.get(manager);
        const live = await manager.countBy(Bid, { studentId: actor.id, status: In(LIVE) });
        if (live >= maxLiveBids) {
          throw new ConflictException(`You can have ${maxLiveBids} open bids. Withdraw one first.`);
        }

        const bid = await manager
          .getRepository(Bid)
          .save({ jobId, studentId: actor.id, ...dto, status: 'ACTIVE' as const });
        const conversation = await manager.getRepository(Conversation).save({ bidId: bid.id });
        await manager.insert(
          ConversationParticipant,
          [actor.id, job.clientId].map((userId) => ({ conversationId: conversation.id, userId })),
        );
        await this.domainEvents.publish(manager, 'bid.received', [job.clientId], {
          jobId,
          jobTitle: job.title,
          bidId: bid.id,
        });
        return bid.id;
      });
    } catch (error) {
      if (isDuplicateError(error)) {
        throw new ConflictException('You already have a bid on this job. Withdraw it first.');
      }
      throw error;
    }
    return this.getView(bidId);
  }

  async withdraw(actor: UserActor, bidId: string): Promise<void> {
    await inTransaction(this.dataSource, async (manager) => {
      const bid = await lockRow(manager, Bid, { id: bidId }, 'Bid');
      if (bid.studentId !== actor.id) throw new NotFoundException('Bid not found.');
      if (bid.status === 'AWARDED') {
        throw new ConflictException('This bid was awarded. Cancel or withdraw from the contract.');
      }
      await this.move(manager, bid, 'WITHDRAWN');
    });
  }

  async withdrawAllForStudent(manager: EntityManager, studentId: string): Promise<void> {
    await manager.update(
      Bid,
      { studentId, status: In(LIVE) },
      { status: 'WITHDRAWN', updatedAt: new Date() },
    );
  }

  async listOwn(studentId: string, page: CursorPageQueryDto): Promise<CursorPage<BidView>> {
    const params = new SqlParams();
    return this.list([`b.student_id = ${params.add(studentId)}`], params, page);
  }

  /** Only the job owner sees the amounts of all bids (FR-15.6). */
  async listForJob(
    actor: UserActor,
    jobId: string,
    page: CursorPageQueryDto,
  ): Promise<CursorPage<BidView>> {
    const isOwner = await this.dataSource
      .getRepository(Job)
      .existsBy({ id: jobId, clientId: actor.id });
    if (!isOwner) throw new NotFoundException('Job not found.');
    const params = new SqlParams();
    return this.list([`b.job_id = ${params.add(jobId)}`], params, page);
  }

  async get(actor: UserActor, bidId: string): Promise<BidView> {
    const bid = await this.getView(bidId);
    if (![bid.studentId, bid.clientId].includes(actor.id) && !isStaff(actor)) {
      throw new NotFoundException('Bid not found.');
    }
    return bid;
  }

  async hasBids(manager: EntityManager, jobId: string): Promise<boolean> {
    return manager.existsBy(Bid, { jobId });
  }

  /** Repeats every bidding rule at the moment of award (FR-16.7) and selects the bid. */
  async award(manager: EntityManager, job: Job, bidId: string): Promise<Bid> {
    const bid = await lockRow(manager, Bid, { id: bidId, jobId: job.id }, 'Bid');
    assertMove('bid', bid.status, 'AWARDED');
    if (bid.status !== 'ACTIVE') throw new ConflictException('This bid is no longer active.');
    await lockRow(manager, User, { id: bid.studentId }, 'Student');
    try {
      await this.assertAllowed(manager, job, bid.studentId, bid);
    } catch (error) {
      if (error instanceof ForbiddenException || error instanceof BadRequestException) {
        throw new ConflictException(`This bid cannot be awarded now. ${error.message}`);
      }
      throw error;
    }
    await this.move(manager, bid, 'AWARDED');
    await this.moveAll(manager, job, ['ACTIVE'], 'STANDBY', 'bid.standby');
    return bid;
  }

  /** Rejects every bid that is still waiting, when a job is funded, cancelled or expired. */
  async rejectLive(manager: EntityManager, job: Job): Promise<void> {
    await this.moveAll(manager, job, LIVE, 'REJECTED', 'bid.rejected');
  }

  /** Updates bids after a contract was cancelled before funding (FR-16.6). */
  async settleCancelledAward(
    manager: EntityManager,
    job: Job,
    bidId: string,
    cancelledByStudent: boolean,
  ): Promise<void> {
    const bid = await lockRow(manager, Bid, { id: bidId }, 'Bid');
    const isOpen = job.status === 'OPEN';
    await this.move(
      manager,
      bid,
      cancelledByStudent ? 'WITHDRAWN' : isOpen ? 'ACTIVE' : 'REJECTED',
    );
    if (isOpen) await this.moveAll(manager, job, ['STANDBY'], 'ACTIVE', 'bid.active');
    else await this.rejectLive(manager, job);
  }

  private async move(manager: EntityManager, bid: Bid, to: BidStatus): Promise<void> {
    assertMove('bid', bid.status, to);
    await manager.update(Bid, bid.id, { status: to, updatedAt: new Date() });
    bid.status = to;
  }

  private async moveAll(
    manager: EntityManager,
    job: Job,
    from: BidStatus[],
    to: BidStatus,
    eventType: string,
  ): Promise<void> {
    from.forEach((status) => assertMove('bid', status, to));
    const moved = await sql<{ studentId: string }>(
      manager,
      `UPDATE bids SET status = $3, updated_at = now()
       WHERE job_id = $1 AND status = ANY($2::varchar[]) RETURNING student_id`,
      [job.id, from, to],
    );
    await this.domainEvents.publish(
      manager,
      eventType,
      moved.map((bid) => bid.studentId),
      { jobId: job.id, jobTitle: job.title },
    );
  }

  private async assertAccepting(manager: EntityManager, job: Job): Promise<void> {
    const client = await manager.findOneBy(User, { id: job.clientId });
    if (job.status !== 'OPEN' || job.hiddenAt || client?.status !== 'ACTIVE') {
      throw new ConflictException('This job is not accepting bids.');
    }
  }

  private async assertAllowed(
    manager: EntityManager,
    job: Job,
    studentId: string,
    offer: { amountPoisha: number; deliveryDays: number },
  ): Promise<void> {
    await this.eligibilityService.assertEligible(studentId, manager);
    if (await this.blocksService.isBlocked(studentId, job.clientId, manager)) {
      // Does not say who blocked whom (FR-50.2).
      throw new ForbiddenException('Bidding is not available between these accounts.');
    }
    const [min, max] = [job.budgetMinPoisha as number, job.budgetMaxPoisha as number];
    if (offer.amountPoisha < min || offer.amountPoisha > max) {
      throw new BadRequestException(
        `The amount must be from BDT ${min / 100} to BDT ${max / 100}.`,
      );
    }
    if (addMs(new Date(), offer.deliveryDays * DAY_MS) > (job.deadlineAt as Date)) {
      throw new BadRequestException('The delivery time ends after the deadline of the job.');
    }
  }

  private async list(
    where: string[],
    params: SqlParams,
    page: CursorPageQueryDto,
  ): Promise<CursorPage<BidView>> {
    return sqlPage<BidView>(
      this.dataSource,
      { fields: VIEW_FIELDS, from: VIEW_FROM, where, params, at: 'b.created_at', id: 'b.id' },
      page,
    );
  }

  private async getView(bidId: string): Promise<BidView> {
    const bid = await sqlOne<BidView>(
      this.dataSource,
      `SELECT ${VIEW_FIELDS} FROM ${VIEW_FROM} WHERE b.id = $1`,
      [bidId],
    );
    if (!bid) throw new NotFoundException('Bid not found.');
    return bid;
  }
}
