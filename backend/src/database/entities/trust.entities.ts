import { Entity } from 'typeorm';

import { CreatedAt, Int, KeyColumn, Money, SerialId, Text, Timestamp } from '@/database/columns';

@Entity('reviews')
export class Review {
  @SerialId('RVW', 'review') id!: string;
  @Text() contractId!: string;
  @Text() reviewerId!: string;
  @Text() revieweeId!: string;
  @Int() rating!: number;
  @Text({ nullable: true }) comment!: string | null;
  @Text({ nullable: true }) response!: string | null;
  @Timestamp({ nullable: true }) publishedAt!: Date | null;
  @Timestamp({ nullable: true }) hiddenAt!: Date | null;
  @CreatedAt() createdAt!: Date;
}

export const DISPUTE_REASONS = [
  'WORK_NOT_AS_AGREED',
  'NO_RESPONSE',
  'UNFAIR_REVISION',
  'LATE_DELIVERY',
  'OTHER',
] as const;
export type DisputeReason = (typeof DISPUTE_REASONS)[number] | 'ACCOUNT_SUSPENDED';
export const DISPUTE_OUTCOMES = ['RELEASE_FULL', 'REFUND_FULL', 'SPLIT'] as const;
export type DisputeOutcome = (typeof DISPUTE_OUTCOMES)[number];

@Entity('disputes')
export class Dispute {
  @SerialId('DSP', 'dispute') id!: string;
  @Text() contractId!: string;
  /** Empty when the system opened the dispute because an account was suspended. */
  @Text({ nullable: true }) raisedById!: string | null;
  @Text() reason!: DisputeReason;
  @Text() statement!: string;
  @Text({ default: 'OPEN' }) status!: 'OPEN' | 'AWAITING_DECISION' | 'RESOLVED';
  @Timestamp() responseDueAt!: Date;
  @Timestamp({ nullable: true }) respondedAt!: Date | null;
  @Timestamp({ nullable: true }) escalatedAt!: Date | null;
  @Text({ nullable: true }) outcome!: DisputeOutcome | null;
  @Money({ nullable: true }) releasedPoisha!: number | null;
  @Money({ nullable: true }) refundedPoisha!: number | null;
  @Text({ nullable: true }) workOwner!: 'CLIENT' | 'STUDENT' | null;
  @Text({ nullable: true }) rationale!: string | null;
  @Text({ nullable: true }) resolvedById!: string | null;
  @Timestamp({ nullable: true }) resolvedAt!: Date | null;
  @CreatedAt() createdAt!: Date;
}

@Entity('dispute_messages')
export class DisputeMessage {
  @SerialId('DMG', 'dispute_message') id!: string;
  @Text() disputeId!: string;
  @Text() senderId!: string;
  @Text() body!: string;
  @Text({ nullable: true }) fileId!: string | null;
  @CreatedAt() createdAt!: Date;
}

export const REPORT_TARGETS = ['JOB', 'MESSAGE', 'PROFILE', 'REVIEW'] as const;
export type ReportTarget = (typeof REPORT_TARGETS)[number];
export const REPORT_REASONS = [
  'ACADEMIC_MISCONDUCT',
  'FRAUD',
  'HARASSMENT',
  'INAPPROPRIATE_CONTENT',
  'OFF_PLATFORM_PAYMENT',
  'SPAM',
  'OTHER',
] as const;
export type ReportReason = (typeof REPORT_REASONS)[number] | 'PROHIBITED_CONTENT';

@Entity('content_reports')
export class ContentReport {
  @SerialId('RPT', 'content_report') id!: string;
  /** Empty when automatic screening created the report. */
  @Text({ nullable: true }) reporterId!: string | null;
  @Text() targetType!: ReportTarget;
  @Text() targetId!: string;
  @Text() ownerId!: string;
  @Text() reason!: ReportReason;
  @Text({ nullable: true }) details!: string | null;
  @Text({ default: 'OPEN' }) status!: 'OPEN' | 'HIDDEN' | 'UPHELD' | 'DISMISSED';
  @Text({ nullable: true }) resolution!: string | null;
  @Text({ nullable: true }) resolvedById!: string | null;
  @Timestamp({ nullable: true }) resolvedAt!: Date | null;
  @CreatedAt() createdAt!: Date;
}

@Entity('conversations')
export class Conversation {
  @SerialId('CNV', 'conversation') id!: string;
  @Text() bidId!: string;
  @Text({ nullable: true }) contractId!: string | null;
  @Timestamp({ default: () => 'now()' }) lastMessageAt!: Date;
  @CreatedAt() createdAt!: Date;
}

@Entity('conversation_participants')
export class ConversationParticipant {
  @KeyColumn() conversationId!: string;
  @KeyColumn() userId!: string;
  @Timestamp({ nullable: true }) lastReadAt!: Date | null;
}

@Entity('messages')
export class Message {
  @SerialId('MSG', 'message') id!: string;
  @Text() conversationId!: string;
  @Text() senderId!: string;
  @Text() body!: string;
  @Text({ nullable: true }) fileId!: string | null;
  @Timestamp({ nullable: true }) hiddenAt!: Date | null;
  @CreatedAt() createdAt!: Date;
}
