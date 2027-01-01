import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';

import { AccountsService } from '@/accounts/accounts.service';
import { Auth, CurrentActor, Staff } from '@/common/decorators/auth.decorator';
import { ReasonDto } from '@/common/dto/reason.dto';
import { Role } from '@/common/enums/role.enum';
import { UserStatus } from '@/common/enums/user-status.enum';
import { CursorPageQueryDto } from '@/common/pagination/cursor-page';
import { UserActor } from '@/common/types/actor.type';
import { EnumField, IntField, StringField } from '@/common/validators/fields';

class SearchUsersDto extends CursorPageQueryDto {
  @StringField({ min: 2, max: 100, optional: true, description: 'Name, e-mail or ID.' })
  q?: string;

  @EnumField(Object.values(Role), { optional: true })
  role?: Role;

  @EnumField(Object.values(UserStatus), { optional: true })
  status?: UserStatus;
}

class ContractCapDto {
  @IntField({ min: 1, max: 20, nullable: true, description: 'null restores the default limit.' })
  contractCap!: number | null;
}

@ApiTags('Accounts')
@Controller()
export class AccountsController {
  constructor(private readonly accountsService: AccountsService) {}

  @Delete('me')
  @Auth(Role.STUDENT, Role.CLIENT)
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete my account. 409 lists anything that must be settled first' })
  async deleteOwn(@CurrentActor() actor: UserActor) {
    await this.accountsService.delete(actor, actor.id, null);
  }

  @Get('admin/users')
  @Staff()
  @ApiOperation({ summary: 'Search users' })
  async search(@Query() query: SearchUsersDto) {
    return this.accountsService.search(query, query);
  }

  @Get('admin/users/:userId')
  @Staff()
  @ApiOperation({ summary: 'View a user with recent staff actions' })
  async get(@Param('userId') id: string) {
    return { data: await this.accountsService.getDetails(id) };
  }

  @Delete('admin/users/:userId')
  @Auth(Role.ADMIN)
  @HttpCode(204)
  @ApiOperation({ summary: 'Soft-delete a user' })
  async delete(
    @CurrentActor() actor: UserActor,
    @Param('userId') id: string,
    @Body() dto: ReasonDto,
  ) {
    await this.accountsService.delete(actor, id, dto.reason);
  }

  @Post('admin/users/:userId/suspend')
  @Staff()
  @HttpCode(204)
  @ApiOperation({ summary: 'Suspend a user. Funded contracts move to dispute' })
  async suspend(
    @CurrentActor() actor: UserActor,
    @Param('userId') id: string,
    @Body() dto: ReasonDto,
  ) {
    await this.accountsService.suspend(actor, id, dto.reason);
  }

  @Post('admin/users/:userId/reinstate')
  @Staff()
  @HttpCode(204)
  @ApiOperation({ summary: 'End a suspension and restore the previous state' })
  async reinstate(
    @CurrentActor() actor: UserActor,
    @Param('userId') id: string,
    @Body() dto: ReasonDto,
  ) {
    await this.accountsService.reinstate(actor, id, dto.reason);
  }

  @Post('admin/users/:userId/request-reverification')
  @Auth(Role.ADMIN)
  @HttpCode(204)
  @ApiOperation({ summary: 'Require a student to verify again' })
  async reverify(
    @CurrentActor() actor: UserActor,
    @Param('userId') id: string,
    @Body() dto: ReasonDto,
  ) {
    await this.accountsService.requestReverification(actor, id, dto.reason);
  }

  @Patch('admin/users/:userId/contract-cap')
  @Auth(Role.ADMIN)
  @ApiOperation({ summary: 'Set a personal limit of active contracts for a student' })
  async contractCap(
    @CurrentActor() actor: UserActor,
    @Param('userId') id: string,
    @Body() dto: ContractCapDto,
  ) {
    return { data: await this.accountsService.setContractCap(actor, id, dto.contractCap) };
  }
}
