import { CursorPageQueryDto } from '@/common/pagination/cursor-page';
import { EnumField, IntField, MAX_AMOUNT_POISHA, StringField } from '@/common/validators/fields';
import {
  ContentReport,
  Dispute,
  DISPUTE_OUTCOMES,
  DISPUTE_REASONS,
  DisputeOutcome,
  DisputeReason,
  REPORT_REASONS,
  REPORT_TARGETS,
  ReportReason,
  ReportTarget,
} from '@/database/entities/trust.entities';

export class CreateReviewDto {
  @IntField({ min: 1, max: 5, example: 5 })
  rating!: number;

  @StringField({ max: 1000, optional: true })
  comment?: string;
}

export class ReviewResponseDto {
  @StringField({ min: 2, max: 1000 })
  response!: string;
}

export class RaiseDisputeDto {
  @EnumField(DISPUTE_REASONS)
  reason!: DisputeReason;

  @StringField({ min: 100, max: 5000, description: 'What happened, in at least 100 characters.' })
  statement!: string;
}

export class DisputeMessageDto {
  @StringField({ min: 1, max: 5000 })
  body!: string;
}

export class ListDisputesDto extends CursorPageQueryDto {
  @EnumField(['OPEN', 'AWAITING_DECISION', 'RESOLVED'], {
    optional: true,
    description: 'Without a value, every unresolved dispute is listed.',
  })
  status?: Dispute['status'];
}

export class ResolveDisputeDto {
  @EnumField(DISPUTE_OUTCOMES)
  outcome!: DisputeOutcome;

  @IntField({ min: 0, max: MAX_AMOUNT_POISHA, optional: true, description: 'Needed for a split.' })
  releasedAmountPoisha?: number;

  @IntField({ min: 0, max: MAX_AMOUNT_POISHA, optional: true, description: 'Needed for a split.' })
  refundedAmountPoisha?: number;

  @EnumField(['CLIENT', 'STUDENT'], {
    optional: true,
    description: 'Needed for a split: who owns the work afterwards (BR-19).',
  })
  workOwner?: 'CLIENT' | 'STUDENT';

  @StringField({ min: 20, max: 5000, description: 'Shown to both parties.' })
  rationale!: string;
}

export class ReportContentDto {
  @EnumField(REPORT_REASONS)
  reason!: ReportReason;

  @StringField({ max: 2000, optional: true })
  details?: string;
}

export class CreateReportDto extends ReportContentDto {
  @EnumField(REPORT_TARGETS)
  targetType!: ReportTarget;

  @StringField({ max: 20, pattern: /^[A-Z]{3}-\d+$/, message: 'targetId must look like JOB-01' })
  targetId!: string;
}

export class ListReportsDto extends CursorPageQueryDto {
  @EnumField(['OPEN', 'HIDDEN', 'UPHELD', 'DISMISSED'], {
    optional: true,
    description: 'Without a value, every undecided report is listed.',
  })
  status?: ContentReport['status'];

  @EnumField(REPORT_TARGETS, { optional: true })
  targetType?: ReportTarget;
}

export class ResolveReportDto {
  @EnumField(['UPHELD', 'DISMISSED'])
  decision!: 'UPHELD' | 'DISMISSED';

  @EnumField(['NONE', 'WARN', 'SUSPEND'], { optional: true })
  action?: 'NONE' | 'WARN' | 'SUSPEND';

  @StringField({ min: 10, max: 500 })
  reason!: string;
}
