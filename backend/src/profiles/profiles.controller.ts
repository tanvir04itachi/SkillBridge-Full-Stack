import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';

import { Auth, CurrentActor } from '@/common/decorators/auth.decorator';
import { Role } from '@/common/enums/role.enum';
import { CursorPageQueryDto } from '@/common/pagination/cursor-page';
import { UserActor } from '@/common/types/actor.type';
import { BlocksService } from '@/profiles/blocks.service';
import {
  BlockUserDto,
  UpdateClientProfileDto,
  UpdateStudentProfileDto,
} from '@/profiles/profiles.dto';
import { ProfilesService } from '@/profiles/profiles.service';

@ApiTags('Profiles')
@Controller()
export class ProfilesController {
  constructor(
    private readonly profilesService: ProfilesService,
    private readonly blocksService: BlocksService,
  ) {}

  @Get('students/:studentId')
  @ApiOperation({ summary: 'View a public student profile' })
  async student(@Param('studentId') id: string) {
    return { data: await this.profilesService.getPublicStudent(id) };
  }

  @Get('clients/:clientId')
  @Auth()
  @ApiOperation({ summary: 'View a client profile and reputation' })
  async client(@Param('clientId') id: string) {
    return { data: await this.profilesService.getPublicClient(id) };
  }

  @Get('me/student-profile')
  @Auth(Role.STUDENT)
  @ApiOperation({ summary: 'View my student profile' })
  async ownStudent(@CurrentActor() actor: UserActor) {
    return { data: await this.profilesService.getOwnStudent(actor.id) };
  }

  @Patch('me/student-profile')
  @Auth(Role.STUDENT)
  @ApiOperation({ summary: 'Update my student profile' })
  async updateStudent(@CurrentActor() actor: UserActor, @Body() dto: UpdateStudentProfileDto) {
    return { data: await this.profilesService.updateStudent(actor, dto) };
  }

  @Get('me/client-profile')
  @Auth(Role.CLIENT)
  @ApiOperation({ summary: 'View my client profile' })
  async ownClient(@CurrentActor() actor: UserActor) {
    return { data: await this.profilesService.getOwnClient(actor.id) };
  }

  @Patch('me/client-profile')
  @Auth(Role.CLIENT)
  @ApiOperation({ summary: 'Update my client profile' })
  async updateClient(@CurrentActor() actor: UserActor, @Body() dto: UpdateClientProfileDto) {
    return { data: await this.profilesService.updateClient(actor, dto) };
  }

  @Get('me/blocks')
  @Auth(Role.STUDENT, Role.CLIENT)
  @ApiOperation({ summary: 'List the users I blocked' })
  async blocks(@CurrentActor() actor: UserActor, @Query() page: CursorPageQueryDto) {
    return this.blocksService.list(actor.id, page);
  }

  @Post('me/blocks')
  @Auth(Role.STUDENT, Role.CLIENT)
  @HttpCode(204)
  @ApiOperation({ summary: 'Block a user. Existing contracts continue' })
  async block(@CurrentActor() actor: UserActor, @Body() dto: BlockUserDto) {
    await this.blocksService.block(actor.id, dto.userId);
  }

  @Delete('me/blocks/:userId')
  @Auth(Role.STUDENT, Role.CLIENT)
  @HttpCode(204)
  @ApiOperation({ summary: 'Unblock a user' })
  async unblock(@CurrentActor() actor: UserActor, @Param('userId') userId: string) {
    await this.blocksService.unblock(actor.id, userId);
  }
}
