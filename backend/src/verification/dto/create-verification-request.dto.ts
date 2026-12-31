import { ApiProperty } from '@nestjs/swagger';
import { IsISO8601, IsString, Matches, MaxLength, MinLength } from 'class-validator';

import { Trim } from '@/common/utils/trim';

export class CreateVerificationRequestDto {
  @ApiProperty({ example: 'UNI-01', pattern: '^UNI-[0-9]+$' })
  @Matches(/^UNI-\d+$/, { message: 'universityId must use the UNI-01 format' })
  universityId!: string;

  @ApiProperty({
    example: 'DEMO-PENDING-0001',
    description: 'A fake student ID beginning with DEMO-.',
  })
  @Trim()
  @IsString()
  @MinLength(4)
  @MaxLength(100)
  studentIdNumber!: string;

  @ApiProperty({ example: '2028-12-31', description: 'Expected graduation date, in the future.' })
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'graduationDate must use the YYYY-MM-DD format' })
  @IsISO8601({ strict: true }, { message: 'graduationDate must be a real date' })
  graduationDate!: string;
}

/** Documents the multipart form for Swagger; the file itself is read by the upload interceptor. */
export class VerificationUploadDto extends CreateVerificationRequestDto {
  @ApiProperty({
    type: 'string',
    format: 'binary',
    description: 'Fake demo document only. JPEG, PNG or PDF, at most 10 MB.',
  })
  document!: unknown;
}
