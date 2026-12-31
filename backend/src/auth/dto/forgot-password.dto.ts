import { IsEmail } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

import { Trim } from '@/common/utils/trim';

export class ForgotPasswordDto {
  @ApiProperty({ example: 'student.one@aiub.demo' })
  @Trim()
  @IsEmail()
  email!: string;
}
