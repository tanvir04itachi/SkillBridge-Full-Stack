import { Module } from '@nestjs/common';

import { FilesModule } from '@/files/files.module';
import { BidsService } from '@/jobs/bids.service';
import { BidsController, JobsController } from '@/jobs/jobs.controller';
import { JobsService } from '@/jobs/jobs.service';
import { MatchingService } from '@/jobs/matching.service';
import { ProfilesModule } from '@/profiles/profiles.module';
import { SkillsModule } from '@/skills/skills.module';
import { WellbeingModule } from '@/wellbeing/wellbeing.module';

@Module({
  imports: [FilesModule, ProfilesModule, SkillsModule, WellbeingModule],
  controllers: [JobsController, BidsController],
  providers: [JobsService, BidsService, MatchingService],
  exports: [JobsService, BidsService],
})
export class JobsModule {}
