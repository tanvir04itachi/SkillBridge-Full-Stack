import { IsString, MaxLength, MinLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class RejectVerificationDto {
  @ApiProperty({ example: 'The demo student ID could not be verified.' })
  @IsString()
  @MinLength(5)
  @MaxLength(1000)
  reason!: string;
}
