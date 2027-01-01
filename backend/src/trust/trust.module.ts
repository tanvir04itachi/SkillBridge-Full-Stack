import { Module } from '@nestjs/common';

import { AccountsModule } from '@/accounts/accounts.module';
import { ContractsModule } from '@/contracts/contracts.module';
import { JobsModule } from '@/jobs/jobs.module';
import { SkillsModule } from '@/skills/skills.module';
import { DisputesModule } from '@/trust/disputes.module';
import { ModerationService } from '@/trust/moderation.service';
import { ReviewsService } from '@/trust/reviews.service';
import {
  DisputesController,
  ModerationController,
  ReviewsController,
} from '@/trust/trust.controller';

@Module({
  imports: [AccountsModule, ContractsModule, DisputesModule, JobsModule, SkillsModule],
  controllers: [ReviewsController, DisputesController, ModerationController],
  providers: [ReviewsService, ModerationService],
  exports: [ReviewsService],
})
export class TrustModule {}
