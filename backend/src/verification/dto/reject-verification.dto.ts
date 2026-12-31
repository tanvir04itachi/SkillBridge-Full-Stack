import { IsString, MaxLength, MinLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

import { Trim } from '@/common/utils/trim';

export class RejectVerificationDto {
  @ApiProperty({ example: 'The demo student ID could not be verified.' })
  @Trim()
  @IsString()
  @MinLength(5)
  @MaxLength(1000)
  reason!: string;
}
