import { Module } from '@nestjs/common';

import { AccountsController } from '@/accounts/accounts.controller';
import { AccountsService } from '@/accounts/accounts.service';
import { AuthModule } from '@/auth/auth.module';
import { ContractsModule } from '@/contracts/contracts.module';
import { FilesModule } from '@/files/files.module';
import { JobsModule } from '@/jobs/jobs.module';
import { ProfilesModule } from '@/profiles/profiles.module';
import { DisputesModule } from '@/trust/disputes.module';

@Module({
  imports: [AuthModule, ContractsModule, DisputesModule, FilesModule, JobsModule, ProfilesModule],
  controllers: [AccountsController],
  providers: [AccountsService],
  exports: [AccountsService],
})
export class AccountsModule {}
