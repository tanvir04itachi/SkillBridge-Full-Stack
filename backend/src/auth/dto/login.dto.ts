import { IsEmail, IsOptional, IsString, MaxLength } from 'class-validator';
import { Trim } from '@/common/utils/trim';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class LoginDto {
  @ApiProperty({ example: 'student.one@aiub.demo' })
  @Trim()
  @IsEmail()
  email!: string;

  @ApiProperty({ example: 'DemoPass!123', format: 'password' })
  @IsString()
  @MaxLength(128)
  password!: string;

  @ApiPropertyOptional({
    example: '123456',
    description: 'Authenticator code or recovery code, when two-factor login is on.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  twoFactorCode?: string;
}
