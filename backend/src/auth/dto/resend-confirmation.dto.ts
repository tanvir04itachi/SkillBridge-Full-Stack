import { IsEmail } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

import { Trim } from '@/common/utils/trim';

export class ResendConfirmationDto {
  @ApiProperty({ example: 'new.student@aiub.demo' })
  @Trim()
  @IsEmail()
  email!: string;
}
