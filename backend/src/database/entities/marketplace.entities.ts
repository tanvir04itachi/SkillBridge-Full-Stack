import { Entity } from 'typeorm';

import {
  Bool,
  CreatedAt,
  Decimal,
  Int,
  Json,
  KeyColumn,
  Money,
  SerialId,
  Text,
  Timestamp,
} from '@/database/columns';
import { BidStatus, ContractStatus, EndReason, JobStatus } from '@/contracts/states';

@Entity('jobs')
export class Job {
  @SerialId('JOB', 'job') id!: string;
  @Text() clientId!: string;
  @Text() title!: string;
  @Text({ nullable: true }) description!: string | null;
  @Text({ nullable: true }) categoryId!: string | null;
  @Money({ nullable: true }) budgetMinPoisha!: number | null;
  @Money({ nullable: true }) budgetMaxPoisha!: number | null;
  @Timestamp({ nullable: true }) deadlineAt!: Date | null;
  @Text({ default: 'DRAFT' }) status!: JobStatus;
  /** Set while, or after, moderators check a draft that matched the prohibited-content list. */
  @Text({ nullable: true }) moderationStatus!: 'PENDING' | 'APPROVED' | 'REJECTED' | null;
  @Timestamp({ nullable: true }) integrityConfirmedAt!: Date | null;
  @Timestamp({ nullable: true }) publishedAt!: Date | null;
  @Timestamp({ nullable: true }) hiddenAt!: Date | null;
  @CreatedAt() createdAt!: Date;
  @Timestamp({ default: () => 'now()' }) updatedAt!: Date;
}

@Entity('job_skills')
export class JobSkill {
  @KeyColumn() jobId!: string;
  @KeyColumn() skillId!: string;
  @Int({ default: 1 }) weight!: number;
}

@Entity('job_attachments')
export class JobAttachment {
  @KeyColumn() jobId!: string;
  @KeyColumn() fileId!: string;
}

@Entity('job_invitations')
export class JobInvitation {
  @SerialId('INV', 'job_invitation') id!: string;
  @Text() jobId!: string;
  @Text() studentId!: string;
  @CreatedAt() createdAt!: Date;
}

@Entity('bids')
export class Bid {
  @SerialId('BID', 'bid') id!: string;
  @Text() jobId!: string;
  @Text() studentId!: string;
  @Money() amountPoisha!: number;
  @Int() deliveryDays!: number;
  @Text() proposal!: string;
  @Text({ default: 'ACTIVE' }) status!: BidStatus;
  @CreatedAt() createdAt!: Date;
  @Timestamp({ default: () => 'now()' }) updatedAt!: Date;
}

@Entity('contracts')
export class Contract {
  @SerialId('CON', 'contract') id!: string;
  @Text() jobId!: string;
  @Text() bidId!: string;
  @Text() clientId!: string;
  @Text() studentId!: string;
  @Money() amountPoisha!: number;
  @Decimal() feePercent!: number;
  @Money() feePoisha!: number;
  @Json() scope!: { title: string; description: string; proposal: string };
  @Int() deliveryDays!: number;
  @Timestamp() deadlineAt!: Date;
  @Timestamp() fundingDueAt!: Date;
  @Text({ default: 'AWAITING_ESCROW' }) status!: ContractStatus;
  @Timestamp({ nullable: true }) fundedAt!: Date | null;
  /** When an unanswered submission is approved automatically. */
  @Timestamp({ nullable: true }) reviewDueAt!: Date | null;
  @Int({ default: 0 }) reviewReminders!: number;
  @Timestamp({ nullable: true }) deadlineReminderAt!: Date | null;
  @Bool({ default: false }) portfolioConsent!: boolean;
  @Text({ nullable: true }) endReason!: EndReason | null;
  @Timestamp({ nullable: true }) endedAt!: Date | null;
  @CreatedAt() createdAt!: Date;
}

/** Timeline that both parties can see. */
@Entity('contract_events')
export class ContractEvent {
  @SerialId('CEV', 'contract_event') id!: string;
  @Text() contractId!: string;
  @Text({ nullable: true }) actorId!: string | null;
  @Text() type!: string;
  @Json({ default: {} }) data!: Record<string, unknown>;
  @CreatedAt() createdAt!: Date;
}

@Entity('deadline_extensions')
export class DeadlineExtension {
  @SerialId('EXT', 'deadline_extension') id!: string;
  @Text() contractId!: string;
  @Timestamp() requestedDeadline!: Date;
  @Text() reason!: string;
  @Text({ default: 'PENDING' }) status!: 'PENDING' | 'APPROVED' | 'REJECTED';
  @Timestamp({ nullable: true }) answeredAt!: Date | null;
  @CreatedAt() createdAt!: Date;
}

@Entity('contract_cancellation_requests')
export class CancellationRequest {
  @SerialId('CAN', 'cancellation_request') id!: string;
  @Text() contractId!: string;
  @Text() requestedById!: string;
  @Text() reason!: string;
  @Text({ default: 'PENDING' }) status!: 'PENDING' | 'ACCEPTED' | 'DECLINED';
  @Timestamp({ nullable: true }) answeredAt!: Date | null;
  @CreatedAt() createdAt!: Date;
}

@Entity('submissions')
export class Submission {
  @SerialId('SUB', 'submission') id!: string;
  @Text() contractId!: string;
  @Int() version!: number;
  @Text() message!: string;
  @CreatedAt() createdAt!: Date;
}

@Entity('submission_files')
export class SubmissionFile {
  @KeyColumn() submissionId!: string;
  @KeyColumn() fileId!: string;
}

@Entity('revision_requests')
export class RevisionRequest {
  @SerialId('REV', 'revision_request') id!: string;
  @Text() submissionId!: string;
  @Text() explanation!: string;
  @CreatedAt() createdAt!: Date;
}
