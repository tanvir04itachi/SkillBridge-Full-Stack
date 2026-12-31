import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, MaxLength, MinLength, ValidateIf } from 'class-validator';

import { Trim } from '@/common/utils/trim';

export class UpdateUserDto {
  @ApiPropertyOptional({ example: 'Updated Demo Name' })
  @ValidateIf((dto: UpdateUserDto) => dto.fullName !== undefined)
  @Trim()
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  fullName?: string;
}
