import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { University } from '@/database/entities/university.entity';
import { UniversitiesController } from '@/universities/universities.controller';
import { UniversitiesService } from '@/universities/universities.service';

@Module({
  imports: [TypeOrmModule.forFeature([University])],
  controllers: [UniversitiesController],
  providers: [UniversitiesService],
  exports: [UniversitiesService, TypeOrmModule],
})
export class UniversitiesModule {}
