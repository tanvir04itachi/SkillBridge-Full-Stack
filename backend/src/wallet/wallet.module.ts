import { Module } from '@nestjs/common';

import { LedgerService } from '@/wallet/ledger.service';
import { WalletController } from '@/wallet/wallet.controller';
import { WithdrawalsService } from '@/wallet/withdrawals.service';

@Module({
  controllers: [WalletController],
  providers: [LedgerService, WithdrawalsService],
  exports: [LedgerService],
})
export class WalletModule {}
