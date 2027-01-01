import { StringField } from '@/common/validators/fields';

export class ReasonDto {
  @StringField({ min: 10, max: 500, example: 'The document is not readable.' })
  reason!: string;
}
