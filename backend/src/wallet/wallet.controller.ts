import {
  Body,
  Controller,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { DataSource, In } from 'typeorm';

import { Auth, CurrentActor } from '@/common/decorators/auth.decorator';
import { IdempotencyKey, MoneyOperation } from '@/common/decorators/idempotency-key.decorator';
import { ReasonDto } from '@/common/dto/reason.dto';
import { Role } from '@/common/enums/role.enum';
import { CursorPageQueryDto } from '@/common/pagination/cursor-page';
import { UserActor } from '@/common/types/actor.type';
import { AmountField, EnumField, IdField, StringField } from '@/common/validators/fields';
import { PayoutStatus } from '@/database/entities/money.entities';
import { User } from '@/database/entities/user.entity';
import { AuditService } from '@/platform/audit.service';
import { IdempotencyService } from '@/platform/idempotency.service';
import { available, LedgerService, line, system } from '@/wallet/ledger.service';
import { WithdrawalsService } from '@/wallet/withdrawals.service';

class TopUpDto {
  @IdField('STU|CLI', { example: 'CLI-01' })
  userId!: string;

  @AmountField({ example: 500000 })
  amountPoisha!: number;
}

class WithdrawalDto {
  @AmountField({ example: 50000 })
  amountPoisha!: number;

  @EnumField(['MOCK_MFS'], { example: 'MOCK_MFS' })
  provider!: string;

  @StringField({
    min: 11,
    max: 11,
    pattern: /^01\d{9}$/,
    message: 'accountNumber must have 11 digits and start with 01',
    example: '01000000000',
    description: 'A fake demo account. Never enter a real one.',
  })
  accountNumber!: string;
}

class ListWithdrawalsDto extends CursorPageQueryDto {
  @EnumField(['PENDING', 'APPROVED', 'REJECTED'], { optional: true })
  status?: PayoutStatus;
}

@ApiTags('Wallet (virtual money)')
@Controller()
export class WalletController {
  constructor(
    private readonly ledgerService: LedgerService,
    private readonly withdrawalsService: WithdrawalsService,
    private readonly idempotencyService: IdempotencyService,
    private readonly auditService: AuditService,
    private readonly configService: ConfigService,
    private readonly dataSource: DataSource,
  ) {}

  @Get('wallet')
  @Auth(Role.STUDENT, Role.CLIENT)
  @ApiOperation({ summary: 'View my virtual balance' })
  async wallet(@CurrentActor() actor: UserActor) {
    const { currency, availablePoisha, lockedPoisha } = await this.ledgerService.getWallet(
      actor.id,
    );
    return { data: { currency, availablePoisha, lockedPoisha, isDemoMoney: true } };
  }

  @Get('wallet/ledger')
  @Auth(Role.STUDENT, Role.CLIENT)
  @ApiOperation({ summary: 'List my wallet entries, newest first' })
  async ledger(@CurrentActor() actor: UserActor, @Query() page: CursorPageQueryDto) {
    return this.ledgerService.listEntries(actor.id, page);
  }

  @Get('admin/wallets/:userId/ledger')
  @Auth(Role.ADMIN)
  @ApiOperation({ summary: 'List the wallet entries of a user' })
  async userLedger(@Param('userId') userId: string, @Query() page: CursorPageQueryDto) {
    return this.ledgerService.listEntries(userId, page);
  }

  @Post('wallet/mock-top-up')
  @Auth(Role.ADMIN)
  @HttpCode(200)
  @MoneyOperation()
  @ApiOperation({ summary: 'Add virtual money to a wallet. Not available in production' })
  async topUp(
    @CurrentActor() actor: UserActor,
    @IdempotencyKey() key: string,
    @Body() dto: TopUpDto,
  ) {
    if (this.configService.get<string>('nodeEnv') === 'production') throw new NotFoundException();
    const { userId, amountPoisha } = dto;
    const exists = await this.dataSource
      .getRepository(User)
      .existsBy({ id: userId, role: In([Role.STUDENT, Role.CLIENT]) });
    if (!exists) throw new NotFoundException('User not found.');
    await this.idempotencyService.run(actor.id, key, 'wallet.top-up', dto, async (manager) => {
      await this.ledgerService.post(manager, {
        type: 'MOCK_TOP_UP',
        key: `top-up:${actor.id}:${key}`,
        actor,
        lines: [
          ...line('DEBIT', system('GATEWAY_CLEARING'), amountPoisha),
          ...line('CREDIT', available(userId), amountPoisha),
        ],
      });
      await this.auditService.record(manager, actor, {
        action: 'MOCK_TOP_UP',
        entityType: 'user',
        entityId: userId,
        after: { amountPoisha },
      });
    });
    const wallet = await this.ledgerService.getWallet(userId);
    return { data: { userId, availablePoisha: wallet.availablePoisha } };
  }

  @Get('withdrawals')
  @Auth(Role.STUDENT, Role.CLIENT, Role.ADMIN)
  @ApiOperation({ summary: 'List my withdrawals, or all of them as an administrator' })
  async withdrawals(@CurrentActor() actor: UserActor, @Query() query: ListWithdrawalsDto) {
    return this.withdrawalsService.list(actor, query.status, query);
  }

  @Post('withdrawals')
  @Auth(Role.STUDENT, Role.CLIENT)
  @MoneyOperation()
  @ApiOperation({ summary: 'Request a simulated withdrawal' })
  async withdraw(
    @CurrentActor() actor: UserActor,
    @IdempotencyKey() key: string,
    @Body() dto: WithdrawalDto,
  ) {
    return { data: await this.withdrawalsService.request(actor, key, dto) };
  }

  @Get('admin/withdrawals/:withdrawalId/account')
  @Auth(Role.ADMIN)
  @ApiOperation({ summary: 'Show the full payout account. Every view is audit-logged' })
  async account(@CurrentActor() actor: UserActor, @Param('withdrawalId') id: string) {
    return { data: await this.withdrawalsService.revealAccount(actor, id) };
  }

  @Post('admin/withdrawals/:withdrawalId/approve')
  @Auth(Role.ADMIN)
  @HttpCode(200)
  @MoneyOperation()
  @ApiOperation({ summary: 'Approve a simulated payout' })
  async approve(
    @CurrentActor() actor: UserActor,
    @IdempotencyKey() key: string,
    @Param('withdrawalId') id: string,
  ) {
    return { data: await this.withdrawalsService.approve(actor, key, id) };
  }

  @Post('admin/withdrawals/:withdrawalId/reject')
  @Auth(Role.ADMIN)
  @HttpCode(200)
  @MoneyOperation()
  @ApiOperation({ summary: 'Reject a payout and return the money to the wallet' })
  async reject(
    @CurrentActor() actor: UserActor,
    @IdempotencyKey() key: string,
    @Param('withdrawalId') id: string,
    @Body() dto: ReasonDto,
  ) {
    return { data: await this.withdrawalsService.reject(actor, key, id, dto.reason) };
  }

  @Get('admin/reconciliation')
  @Auth(Role.ADMIN)
  @ApiOperation({ summary: 'Compare every wallet balance with the ledger' })
  async reconciliation() {
    return { data: await this.ledgerService.reconcile() };
  }
}
