import { IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateVerificationRequestDto {
  @ApiProperty({ example: 'UNI-01', pattern: '^UNI-[0-9]+$' })
  @Matches(/^UNI-\d+$/, { message: 'universityId must use the UNI-01 format' })
  universityId!: string;

  @ApiProperty({ example: 'DEMO-PENDING-0001' })
  @IsString()
  @MinLength(4)
  @MaxLength(100)
  studentIdNumber!: string;

  @ApiPropertyOptional({ example: 'demo-document-reference' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  documentReference?: string;
}
