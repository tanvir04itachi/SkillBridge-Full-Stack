import { Module } from '@nestjs/common';

import { ContractTimers } from '@/contracts/contract-timers.service';
import { ContractsController } from '@/contracts/contracts.controller';
import { ContractsService } from '@/contracts/contracts.service';
import { DeliveryService } from '@/contracts/delivery.service';
import { EscrowService } from '@/contracts/escrow.service';
import { FilesModule } from '@/files/files.module';
import { JobsModule } from '@/jobs/jobs.module';
import { WalletModule } from '@/wallet/wallet.module';

@Module({
  imports: [FilesModule, JobsModule, WalletModule],
  controllers: [ContractsController],
  providers: [ContractsService, DeliveryService, EscrowService, ContractTimers],
  exports: [ContractsService, ContractTimers],
})
export class ContractsModule {}
