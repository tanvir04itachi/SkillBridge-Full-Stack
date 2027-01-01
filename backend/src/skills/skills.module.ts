import { Module } from '@nestjs/common';

import { FilesModule } from '@/files/files.module';
import { AssessmentsService } from '@/skills/assessments.service';
import { SkillsAdminController, SkillsController } from '@/skills/skills.controller';
import { SkillsService } from '@/skills/skills.service';

@Module({
  imports: [FilesModule],
  controllers: [SkillsController, SkillsAdminController],
  providers: [SkillsService, AssessmentsService],
  exports: [SkillsService],
})
export class SkillsModule {}
