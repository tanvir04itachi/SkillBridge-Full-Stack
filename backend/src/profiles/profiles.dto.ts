import { DateField, EnumField, IdField, StringField, UrlField } from '@/common/validators/fields';

export class UpdateStudentProfileDto {
  @IdField('UNI', {
    optional: true,
    description: 'Changing it requires verification again.',
  })
  universityId?: string;

  @DateField({ optional: true, description: 'Changing it requires verification again.' })
  graduationDate?: string;

  @StringField({ max: 160, optional: true, nullable: true, example: 'Software Engineering' })
  programme?: string | null;

  @StringField({ max: 40, optional: true, nullable: true, example: '2023' })
  batch?: string | null;

  @StringField({ max: 1000, optional: true, nullable: true })
  biography?: string | null;

  @UrlField({ optional: true, nullable: true, example: 'https://example.test/portfolio' })
  portfolioUrl?: string | null;

  @EnumField(['AVAILABLE', 'LIMITED', 'UNAVAILABLE'], { optional: true })
  availabilityStatus?: string;
}

export class UpdateClientProfileDto {
  @StringField({ min: 2, max: 200, optional: true })
  organizationName?: string;

  @StringField({ max: 80, optional: true, nullable: true, example: 'Startup' })
  organizationType?: string | null;

  @UrlField({ optional: true, nullable: true, example: 'https://example.test' })
  website?: string | null;

  @StringField({ max: 160, optional: true, nullable: true })
  contactPerson?: string | null;

  @StringField({ max: 1000, optional: true, nullable: true })
  biography?: string | null;
}

export class BlockUserDto {
  @IdField('STU|CLI', { example: 'CLI-01' })
  userId!: string;
}
