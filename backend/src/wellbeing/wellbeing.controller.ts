import { Body, Controller, Delete, Get, HttpCode, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';

import { Auth, CurrentActor } from '@/common/decorators/auth.decorator';
import { Role } from '@/common/enums/role.enum';
import { UserActor } from '@/common/types/actor.type';
import { BoolField, DateField } from '@/common/validators/fields';
import { WellbeingService } from '@/wellbeing/wellbeing.service';

class StartStudyModeDto {
  @DateField({ optional: true, description: 'Defaults to today.' })
  startsOn?: string;

  @DateField({ description: 'Last day of the break, at most 60 days including the first day.' })
  endsOn!: string;

  @BoolField({ optional: true, description: 'Required when you have active contracts.' })
  confirmActiveContracts?: boolean;
}

@ApiTags('Wellbeing and alumni')
@Auth(Role.STUDENT)
@Controller('me')
export class WellbeingController {
  constructor(private readonly wellbeingService: WellbeingService) {}

  @Get('study-mode')
  @ApiOperation({ summary: 'View my study break' })
  async getStudyMode(@CurrentActor() actor: UserActor) {
    return { data: await this.wellbeingService.getStudyMode(actor.id) };
  }

  @Post('study-mode')
  @ApiOperation({ summary: 'Start a study break. New bids and awards stop; contracts continue' })
  async start(@CurrentActor() actor: UserActor, @Body() dto: StartStudyModeDto) {
    return { data: await this.wellbeingService.startStudyMode(actor.id, dto) };
  }

  @Delete('study-mode')
  @HttpCode(204)
  @ApiOperation({ summary: 'End my study break' })
  async end(@CurrentActor() actor: UserActor) {
    await this.wellbeingService.endStudyMode(actor.id);
  }

  @Get('alumni-access')
  @ApiOperation({ summary: 'View my alumni access and whether I can activate it' })
  async getAlumni(@CurrentActor() actor: UserActor) {
    return { data: await this.wellbeingService.getAlumniAccess(actor.id) };
  }

  @Post('alumni-access/activate')
  @HttpCode(200)
  @ApiOperation({ summary: 'Activate alumni access after graduation' })
  async activateAlumni(@CurrentActor() actor: UserActor) {
    return { data: await this.wellbeingService.activateAlumni(actor) };
  }
}
