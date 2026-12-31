import { IsEmail } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class ResendConfirmationDto {
  @ApiProperty({ example: 'new.student@aiub.demo' })
  @IsEmail()
  email!: string;
}
