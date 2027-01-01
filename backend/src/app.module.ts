import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';

import configuration from '@/config/configuration';
import { validateEnvironment } from '@/config/env.validation';
import { DatabaseModule } from '@/database/database.module';
import { AccountsModule } from '@/accounts/accounts.module';
import { AdminModule } from '@/admin/admin.module';
import { ContractsModule } from '@/contracts/contracts.module';
import { JobsModule } from '@/jobs/jobs.module';
import { MessagingModule } from '@/messaging/messaging.module';
import { NotificationsModule } from '@/notifications/notifications.module';
import { PaymentsModule } from '@/payments/payments.module';
import { PlatformModule } from '@/platform/platform.module';
import { ProfilesModule } from '@/profiles/profiles.module';
import { SkillsModule } from '@/skills/skills.module';
import { TrustModule } from '@/trust/trust.module';
import { WalletModule } from '@/wallet/wallet.module';
import { WellbeingModule } from '@/wellbeing/wellbeing.module';
import { AuthModule } from '@/auth/auth.module';
import { HealthModule } from '@/health/health.module';
import { MailModule } from '@/mail/mail.module';
import { UniversitiesModule } from '@/universities/universities.module';
import { UsersModule } from '@/users/users.module';
import { VerificationModule } from '@/verification/verification.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, load: [configuration], validate: validateEnvironment }),
    ScheduleModule.forRoot(),
    DatabaseModule,
    PlatformModule,
    NotificationsModule,
    UsersModule,
    MailModule,
    AuthModule,
    UniversitiesModule,
    VerificationModule,
    SkillsModule,
    WellbeingModule,
    ProfilesModule,
    JobsModule,
    WalletModule,
    ContractsModule,
    PaymentsModule,
    TrustModule,
    MessagingModule,
    AccountsModule,
    AdminModule,
    HealthModule,
  ],
})
export class AppModule {}
