import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Equals, IsEmail, IsIn, IsString, MaxLength, MinLength, ValidateIf } from 'class-validator';

import { Role } from '@/common/enums/role.enum';
import { Trim } from '@/common/utils/trim';
import { MeetsPasswordPolicy } from '@/common/validators/password-policy.validator';

export class RegisterDto {
  /** Staff accounts can never be created through public registration. */
  @ApiProperty({ enum: [Role.STUDENT, Role.CLIENT], example: Role.STUDENT })
  @IsIn([Role.STUDENT, Role.CLIENT], { message: 'role must be STUDENT or CLIENT' })
  role!: Role.STUDENT | Role.CLIENT;

  @ApiProperty({ example: 'new.student@aiub.demo' })
  @Trim()
  @IsEmail()
  @MaxLength(320)
  email!: string;

  @ApiProperty({
    example: 'DemoPass!123',
    minLength: 10,
    format: 'password',
    description: 'At least three of: lowercase, uppercase, digit, symbol. Common ones are refused.',
  })
  @MeetsPasswordPolicy()
  password!: string;

  @ApiProperty({ example: 'New Demo Student' })
  @Trim()
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  fullName!: string;

  @ApiPropertyOptional({ example: 'Demo Startup Ltd.', description: 'Required for clients.' })
  @ValidateIf(
    (dto: RegisterDto) => dto.role === Role.CLIENT || (dto.organizationName ?? null) !== null,
  )
  @Trim()
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  organizationName?: string;

  @ApiProperty({
    example: true,
    description: 'Must be true. Records acceptance of the terms of service and privacy policy.',
  })
  @Equals(true, { message: 'You must accept the terms of service and privacy policy.' })
  acceptedPolicies!: boolean;
}
