import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';

import configuration from '@/config/configuration';
import { validateEnvironment } from '@/config/env.validation';
import { DatabaseModule } from '@/database/database.module';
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
    UsersModule,
    MailModule,
    AuthModule,
    UniversitiesModule,
    VerificationModule,
    HealthModule,
  ],
})
export class AppModule {}
