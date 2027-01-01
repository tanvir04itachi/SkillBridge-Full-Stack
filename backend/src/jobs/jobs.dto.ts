import { CursorPageQueryDto } from '@/common/pagination/cursor-page';
import {
  AmountField,
  ConfirmField,
  DateTimeField,
  EnumField,
  IdField,
  IntField,
  NumberField,
  ObjectListField,
  StringField,
} from '@/common/validators/fields';
import { JobStatus } from '@/contracts/states';

class JobSkillDto {
  @IdField('SKL')
  skillId!: string;

  @IntField({ min: 1, max: 5, optional: true, example: 3, description: 'Importance, from 1 to 5.' })
  weight?: number;
}

export class UpdateJobDto {
  @StringField({ min: 10, max: 120, optional: true, example: 'Design a poster for a book fair' })
  title?: string;

  @StringField({ min: 50, max: 5000, optional: true, description: 'From 50 to 5000 characters.' })
  description?: string;

  @IdField('CAT', { optional: true })
  categoryId?: string;

  @ObjectListField(() => JobSkillDto, { min: 1, max: 10, uniqueBy: 'skillId', optional: true })
  skills?: JobSkillDto[];

  @AmountField({ optional: true, example: 100000 })
  budgetMinPoisha?: number;

  @AmountField({ optional: true, example: 300000 })
  budgetMaxPoisha?: number;

  @EnumField(['BDT'], { optional: true })
  currency?: 'BDT';

  @DateTimeField({ optional: true })
  deadlineAt?: string;
}

export class CreateJobDto extends UpdateJobDto {
  @StringField({ min: 10, max: 120, example: 'Design a poster for a book fair' })
  declare title: string;
}

export class PublishJobDto {
  @ConfirmField(
    'Confirms that the job does not ask for graded assignments, theses or help during an exam.',
  )
  academicIntegrityConfirmed!: true;
}

export const JOB_SORTS = ['newest', 'budget_desc', 'deadline', 'match_score'] as const;
export type JobSort = (typeof JOB_SORTS)[number];

export class SearchJobsDto extends CursorPageQueryDto {
  @StringField({ min: 2, max: 100, optional: true, example: 'poster' })
  q?: string;

  @IdField('CAT', { optional: true })
  category?: string;

  @IdField('SKL', { optional: true })
  skillId?: string;

  @AmountField({ optional: true, query: true })
  minBudget?: number;

  @AmountField({ optional: true, query: true })
  maxBudget?: number;

  @DateTimeField({ optional: true })
  deadlineBefore?: string;

  @NumberField({ min: 0, max: 5, optional: true, query: true, example: 4 })
  clientRatingMin?: number;

  @EnumField(JOB_SORTS, { optional: true, description: 'match_score requires a student account.' })
  sort: JobSort = 'newest';
}

export class ListOwnJobsDto extends CursorPageQueryDto {
  @EnumField(['DRAFT', 'OPEN', 'BIDDING_CLOSED', 'AWARDED', 'CLOSED', 'EXPIRED', 'CANCELLED'], {
    optional: true,
  })
  status?: JobStatus;
}

export class InviteStudentDto {
  @IdField('STU')
  studentId!: string;
}

export class LimitDto {
  @IntField({ min: 1, max: 50, optional: true, query: true, example: 20 })
  limit: number = 20;
}

export class CreateBidDto {
  @AmountField({ example: 200000, description: 'Must be within the budget of the job.' })
  amountPoisha!: number;

  @IntField({ min: 1, max: 365, example: 5 })
  deliveryDays!: number;

  @StringField({ min: 50, max: 2000 })
  proposal!: string;
}
