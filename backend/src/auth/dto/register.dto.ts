import {
  IsEmail,
  IsEnum,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

import { Role } from '@/common/enums/role.enum';

export class RegisterDto {
  @ApiProperty({ enum: ['STUDENT', 'CLIENT'], example: 'STUDENT' })
  @IsEnum(Role)
  role!: Role.STUDENT | Role.CLIENT;

  @ApiProperty({ example: 'new.student@aiub.demo' })
  @IsEmail()
  @MaxLength(320)
  email!: string;

  @ApiProperty({ example: 'DemoPass!123', minLength: 10, format: 'password' })
  @IsString()
  @MinLength(10)
  @MaxLength(128)
  @Matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).+$/, {
    message: 'Password must contain lowercase, uppercase and a digit.',
  })
  password!: string;

  @ApiProperty({ example: 'New Demo Student' })
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  fullName!: string;

  @ApiPropertyOptional({ example: 'Demo Startup Ltd.' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  organizationName?: string;
}
