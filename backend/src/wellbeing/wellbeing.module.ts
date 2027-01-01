import { Module } from '@nestjs/common';

import { EligibilityService } from '@/wellbeing/eligibility.service';
import { WellbeingController } from '@/wellbeing/wellbeing.controller';
import { WellbeingService } from '@/wellbeing/wellbeing.service';

@Module({
  controllers: [WellbeingController],
  providers: [EligibilityService, WellbeingService],
  exports: [EligibilityService, WellbeingService],
})
export class WellbeingModule {}
