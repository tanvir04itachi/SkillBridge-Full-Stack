import { Module } from '@nestjs/common';

import { BlocksService } from '@/profiles/blocks.service';
import { ProfilesController } from '@/profiles/profiles.controller';
import { ProfilesService } from '@/profiles/profiles.service';
import { SkillsModule } from '@/skills/skills.module';
import { UniversitiesModule } from '@/universities/universities.module';

@Module({
  imports: [SkillsModule, UniversitiesModule],
  controllers: [ProfilesController],
  providers: [ProfilesService, BlocksService],
  exports: [ProfilesService, BlocksService],
})
export class ProfilesModule {}
