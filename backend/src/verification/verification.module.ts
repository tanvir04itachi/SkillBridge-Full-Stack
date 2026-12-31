import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { VerificationRequest } from '@/database/entities/verification-request.entity';
import { FilesModule } from '@/files/files.module';
import { MailModule } from '@/mail/mail.module';
import { UniversitiesModule } from '@/universities/universities.module';
import { UsersModule } from '@/users/users.module';
import { DocumentRetentionService } from '@/verification/document-retention.service';
import { MockUniversityVerificationAdapter } from '@/verification/mock-university-verification.adapter';
import { UNIVERSITY_VERIFICATION_PORT } from '@/verification/mock-university-verification.port';
import { VerificationController } from '@/verification/verification.controller';
import { VerificationService } from '@/verification/verification.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([VerificationRequest]),
    UsersModule,
    UniversitiesModule,
    FilesModule,
    MailModule,
  ],
  controllers: [VerificationController],
  providers: [
    VerificationService,
    DocumentRetentionService,
    MockUniversityVerificationAdapter,
    { provide: UNIVERSITY_VERIFICATION_PORT, useExisting: MockUniversityVerificationAdapter },
  ],
  exports: [VerificationService],
})
export class VerificationModule {}
