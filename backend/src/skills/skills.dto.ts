import {
  BoolField,
  EnumField,
  IdField,
  IntField,
  ObjectListField,
  StringField,
} from '@/common/validators/fields';
import { SKILL_LEVELS, SkillLevel } from '@/database/entities/student.entities';

export class AddSkillDto {
  @IdField('SKL')
  skillId!: string;

  @EnumField(SKILL_LEVELS, { example: 'INTERMEDIATE' })
  level!: SkillLevel;
}

export class UpdateSkillLevelDto {
  @EnumField(SKILL_LEVELS, { example: 'ADVANCED' })
  level!: SkillLevel;
}

export class NewSkillDto {
  @StringField({ min: 2, max: 80, example: 'Figma' })
  name!: string;

  @IdField('CAT')
  categoryId!: string;
}

export class UpdateSkillDto {
  @StringField({ min: 2, max: 80, optional: true })
  name?: string;

  @IdField('CAT', { optional: true })
  categoryId?: string;

  @BoolField({ optional: true })
  isActive?: boolean;
}

export class NewCategoryDto {
  @StringField({ min: 2, max: 80, example: 'Design' })
  name!: string;
}

export class UpdateCategoryDto {
  @StringField({ min: 2, max: 80, optional: true })
  name?: string;

  @BoolField({ optional: true })
  isActive?: boolean;
}

class AnswerDto {
  @IdField('QST')
  questionId!: string;

  @IntField({ min: 0, max: 5, example: 2, description: 'Position of the chosen option, from 0.' })
  option!: number;
}

export class SubmitQuizDto {
  @ObjectListField(() => AnswerDto, { min: 0, max: 10, uniqueBy: 'questionId' })
  answers!: AnswerDto[];
}
