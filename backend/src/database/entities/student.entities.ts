import { Entity } from 'typeorm';

import {
  Bool,
  CreatedAt,
  DateOnly,
  Int,
  Json,
  KeyColumn,
  SerialId,
  Text,
  Timestamp,
} from '@/database/columns';

export type ReviewState = 'PENDING' | 'APPROVED' | 'REJECTED';
export const SKILL_LEVELS = ['BEGINNER', 'INTERMEDIATE', 'ADVANCED'] as const;
export type SkillLevel = (typeof SKILL_LEVELS)[number];
/** Weakest to strongest; a skill is only ever promoted. */
export const EVIDENCE_SOURCES = [
  'SELF_DECLARED',
  'QUIZ_ASSESSED',
  'CERTIFICATE_BACKED',
  'CONTRACT_PROVEN',
] as const;
export type EvidenceSource = (typeof EVIDENCE_SOURCES)[number];

@Entity('skill_categories')
export class SkillCategory {
  @SerialId('CAT', 'skill_category') id!: string;
  @Text() name!: string;
  @Bool({ default: true }) isActive!: boolean;
  @CreatedAt() createdAt!: Date;
}

@Entity('skills')
export class Skill {
  @SerialId('SKL', 'skill') id!: string;
  @Text() categoryId!: string;
  @Text() name!: string;
  @Bool({ default: true }) isActive!: boolean;
  @CreatedAt() createdAt!: Date;
}

@Entity('student_skills')
export class StudentSkill {
  @KeyColumn() studentId!: string;
  @KeyColumn() skillId!: string;
  @Text() level!: SkillLevel;
  @Text({ default: 'SELF_DECLARED' }) evidenceSource!: EvidenceSource;
  @CreatedAt() createdAt!: Date;
}

@Entity('skill_proposals')
export class SkillProposal {
  @SerialId('SKP', 'skill_proposal') id!: string;
  @Text() studentId!: string;
  @Text() categoryId!: string;
  @Text() name!: string;
  @Text({ default: 'PENDING' }) status!: ReviewState;
  @Text({ nullable: true }) rejectionReason!: string | null;
  @Text({ nullable: true }) reviewedById!: string | null;
  @Timestamp({ nullable: true }) reviewedAt!: Date | null;
  @CreatedAt() createdAt!: Date;
}

@Entity('skill_certificates')
export class SkillCertificate {
  @SerialId('CRT', 'skill_certificate') id!: string;
  @Text() studentId!: string;
  @Text() skillId!: string;
  @Text() fileId!: string;
  @Text({ default: 'PENDING' }) status!: ReviewState;
  @Text({ nullable: true }) rejectionReason!: string | null;
  @Text({ nullable: true }) reviewedById!: string | null;
  @Timestamp({ nullable: true }) reviewedAt!: Date | null;
  @CreatedAt() createdAt!: Date;
}

@Entity('skill_questions')
export class SkillQuestion {
  @SerialId('QST', 'skill_question') id!: string;
  @Text() skillId!: string;
  @Text() question!: string;
  @Json() options!: string[];
  @Int() correctOption!: number;
  @Bool({ default: true }) isActive!: boolean;
}

@Entity('skill_attempts')
export class SkillAttempt {
  @SerialId('ATT', 'skill_attempt') id!: string;
  @Text() studentId!: string;
  @Text() skillId!: string;
  @Json() questionIds!: string[];
  @Int({ nullable: true }) score!: number | null;
  @Timestamp() startedAt!: Date;
  @Timestamp() expiresAt!: Date;
  @Timestamp({ nullable: true }) submittedAt!: Date | null;
}

@Entity('study_mode_windows')
export class StudyModeWindow {
  @SerialId('STM', 'study_mode') id!: string;
  @Text() studentId!: string;
  @DateOnly() startsOn!: string;
  @DateOnly() endsOn!: string;
  @Timestamp({ nullable: true }) endedAt!: Date | null;
  @CreatedAt() createdAt!: Date;
}

@Entity('alumni_access')
export class AlumniAccess {
  @KeyColumn() userId!: string;
  @Timestamp() activatedAt!: Date;
  @Timestamp() expiresAt!: Date;
  @Timestamp({ nullable: true }) expiryNoticeAt!: Date | null;
}
