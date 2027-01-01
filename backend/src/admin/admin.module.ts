import { Module } from '@nestjs/common';

import { AccountsModule } from '@/accounts/accounts.module';
import { AdminController } from '@/admin/admin.controller';
import { AnalyticsService } from '@/admin/analytics.service';
import { ScheduledTasksService } from '@/admin/scheduled-tasks.service';
import { ContractsModule } from '@/contracts/contracts.module';
import { FilesModule } from '@/files/files.module';
import { JobsModule } from '@/jobs/jobs.module';
import { DisputesModule } from '@/trust/disputes.module';
import { TrustModule } from '@/trust/trust.module';
import { WellbeingModule } from '@/wellbeing/wellbeing.module';

@Module({
  imports: [
    AccountsModule,
    ContractsModule,
    DisputesModule,
    FilesModule,
    JobsModule,
    TrustModule,
    WellbeingModule,
  ],
  controllers: [AdminController],
  providers: [AnalyticsService, ScheduledTasksService],
})
export class AdminModule {}
