import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager, IsNull } from 'typeorm';

import { lockRow, sql, sqlOne } from '@/common/database/sql';
import { inTransaction } from '@/common/database/transaction';
import { UserActor } from '@/common/types/actor.type';
import { isDuplicateError } from '@/common/utils/database-errors';
import { addMs, DAY_MS } from '@/common/utils/dates';
import { ContractsService } from '@/contracts/contracts.service';
import { Contract } from '@/database/entities/marketplace.entities';
import { Review } from '@/database/entities/trust.entities';
import { DomainEvents } from '@/platform/domain-events.service';
import { SkillsService } from '@/skills/skills.service';

/** Reviews stay hidden until both parties wrote one, or until this many days pass (FR-27.2). */
const REVIEW_DAYS = 14;
const REVIEWABLE = ['COMPLETED', 'REFUNDED', 'PART_REFUNDED'];

@Injectable()
export class ReviewsService {
  private readonly logger = new Logger(ReviewsService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly contractsService: ContractsService,
    private readonly skillsService: SkillsService,
    private readonly domainEvents: DomainEvents,
  ) {}

  async create(
    actor: UserActor,
    contractId: string,
    input: { rating: number; comment?: string },
  ): Promise<Review> {
    try {
      const id = await inTransaction(this.dataSource, async (manager) => {
        const contract = await this.contractsService.lockForParty(manager, actor, contractId);
        this.assertReviewable(contract);
        const revieweeId = actor.id === contract.clientId ? contract.studentId : contract.clientId;
        const review = await manager.getRepository(Review).save({
          contractId,
          reviewerId: actor.id,
          revieweeId,
          rating: input.rating,
          comment: input.comment ?? null,
        });
        const written = await manager.findBy(Review, { contractId, publishedAt: IsNull() });
        if (written.length === 2) await this.publish(manager, contract, written);
        return review.id;
      });
      return await this.dataSource.getRepository(Review).findOneByOrFail({ id });
    } catch (error) {
      if (isDuplicateError(error)) {
        throw new ConflictException('You already reviewed this contract.');
      }
      throw error;
    }
  }

  /** Everyone sees published reviews. Authors also see their own while it is still hidden. */
  async listForContract(contractId: string, viewerId: string | null) {
    return sql(
      this.dataSource,
      `SELECT r.id, r.contract_id, r.reviewer_id, u.full_name AS reviewer_name, r.reviewee_id,
              r.rating, r.comment, r.response, r.published_at, r.created_at
       FROM reviews r JOIN users u ON u.id = r.reviewer_id
       WHERE r.contract_id = $1 AND r.hidden_at IS NULL
         AND (r.published_at IS NOT NULL OR r.reviewer_id = $2)
       ORDER BY r.created_at`,
      [contractId, viewerId],
    );
  }

  async respond(actor: UserActor, reviewId: string, response: string): Promise<void> {
    await inTransaction(this.dataSource, async (manager) => {
      const review = await lockRow(manager, Review, { id: reviewId }, 'Review');
      if (review.revieweeId !== actor.id || !review.publishedAt || review.hiddenAt) {
        throw new NotFoundException('Review not found.');
      }
      if (review.response) throw new ConflictException('You already responded to this review.');
      await manager.update(Review, reviewId, { response });
    });
  }

  /** Publishes single reviews once the waiting time is over. */
  async publishDue(): Promise<number> {
    const due = await sql<{ contractId: string }>(
      this.dataSource,
      `SELECT DISTINCT r.contract_id FROM reviews r JOIN contracts c ON c.id = r.contract_id
       WHERE r.published_at IS NULL AND c.ended_at <= $1 LIMIT 200`,
      [addMs(new Date(), -REVIEW_DAYS * DAY_MS)],
    );
    let published = 0;
    for (const { contractId } of due) {
      try {
        await inTransaction(this.dataSource, async (manager) => {
          const contract = await this.contractsService.lockById(manager, contractId);
          const reviews = await manager.findBy(Review, { contractId, publishedAt: IsNull() });
          await this.publish(manager, contract, reviews);
          published += reviews.length;
        });
      } catch (error) {
        this.logger.error(`Could not publish reviews of ${contractId}.`, (error as Error).stack);
      }
    }
    return published;
  }

  /** Used by moderation. A hidden review no longer counts toward the rating. */
  async setHidden(manager: EntityManager, reviewId: string, hiddenAt: Date | null): Promise<void> {
    const review = await lockRow(manager, Review, { id: reviewId }, 'Review');
    await manager.update(Review, reviewId, { hiddenAt });
    await this.updateRating(manager, review.revieweeId);
  }

  private assertReviewable(contract: Contract): void {
    if (!REVIEWABLE.includes(contract.status) || !contract.endedAt) {
      throw new ConflictException('A contract can be reviewed only after it has ended.');
    }
    if (contract.endReason === 'MUTUAL_CANCELLATION') {
      throw new ConflictException('Contracts cancelled by agreement are not reviewed.');
    }
    if (addMs(contract.endedAt, REVIEW_DAYS * DAY_MS) <= new Date()) {
      throw new BadRequestException(`The ${REVIEW_DAYS} days for a review are over.`);
    }
  }

  private async publish(
    manager: EntityManager,
    contract: Contract,
    reviews: Review[],
  ): Promise<void> {
    // The same order every time, so two contracts between the same people cannot deadlock.
    const ordered = [...reviews].sort((a, b) => a.revieweeId.localeCompare(b.revieweeId));
    for (const review of ordered) {
      await manager.update(Review, review.id, { publishedAt: new Date() });
      await this.updateRating(manager, review.revieweeId);
      if (review.revieweeId === contract.studentId) {
        await this.skillsService.promoteFromContracts(manager, contract.studentId);
      }
      await this.domainEvents.publish(manager, 'review.published', [review.revieweeId], {
        contractId: contract.id,
        reviewId: review.id,
      });
    }
  }

  /** Locks the profile first, so two reviews published together are both counted. */
  private async updateRating(manager: EntityManager, userId: string): Promise<void> {
    for (const table of ['student_profiles', 'client_profiles']) {
      const profile = await sqlOne(
        manager,
        `SELECT user_id FROM ${table} WHERE user_id = $1 FOR UPDATE`,
        [userId],
      );
      if (!profile) continue;
      await manager.query(
        `UPDATE ${table} SET (rating_average, rating_count) = (
           SELECT COALESCE(round(avg(rating), 2), 0), count(*) FROM reviews
           WHERE reviewee_id = $1 AND published_at IS NOT NULL AND hidden_at IS NULL)
         WHERE user_id = $1`,
        [userId],
      );
    }
  }
}
