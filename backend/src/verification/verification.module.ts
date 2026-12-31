import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuditLog } from '@/database/entities/audit-log.entity';
import { StudentProfile } from '@/database/entities/student-profile.entity';
import { VerificationRequest } from '@/database/entities/verification-request.entity';
import { UniversitiesModule } from '@/universities/universities.module';
import { UsersModule } from '@/users/users.module';
import { MockUniversityVerificationAdapter } from '@/verification/mock-university-verification.adapter';
import { UNIVERSITY_VERIFICATION_PORT } from '@/verification/mock-university-verification.port';
import { VerificationController } from '@/verification/verification.controller';
import { VerificationService } from '@/verification/verification.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([VerificationRequest, StudentProfile, AuditLog]),
    UsersModule,
    UniversitiesModule,
  ],
  controllers: [VerificationController],
  providers: [
    VerificationService,
    MockUniversityVerificationAdapter,
    { provide: UNIVERSITY_VERIFICATION_PORT, useExisting: MockUniversityVerificationAdapter },
  ],
  exports: [VerificationService],
})
export class VerificationModule {}
