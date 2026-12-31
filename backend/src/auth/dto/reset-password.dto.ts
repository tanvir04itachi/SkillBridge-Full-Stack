import { ApiProperty } from '@nestjs/swagger';
import { IsString, MaxLength, MinLength } from 'class-validator';

import { MeetsPasswordPolicy } from '@/common/validators/password-policy.validator';

export class ResetPasswordDto {
  @ApiProperty({ example: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' })
  @IsString()
  @MinLength(32)
  @MaxLength(128)
  token!: string;

  @ApiProperty({ example: 'NewDemoPass!456', minLength: 10, format: 'password' })
  @MeetsPasswordPolicy()
  password!: string;
}
