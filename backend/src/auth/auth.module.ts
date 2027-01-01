import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { ThrottlerModule } from '@nestjs/throttler';
import { TypeOrmModule } from '@nestjs/typeorm';

import { RefreshToken } from '@/database/entities/refresh-token.entity';
import { MailModule } from '@/mail/mail.module';
import { UsersModule } from '@/users/users.module';
import { accountTracker } from '@/auth/auth-rate-limit.guard';
import { AuthController } from '@/auth/auth.controller';
import { AuthService } from '@/auth/auth.service';
import { TwoFactorController } from '@/auth/two-factor.controller';
import { TwoFactorService } from '@/auth/two-factor.service';
import { JwtStrategy } from '@/auth/strategies/jwt.strategy';

@Module({
  imports: [
    ConfigModule,
    PassportModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        secret: configService.get<string>('jwt.accessSecret') ?? 'skillbridge-local-access-secret',
        signOptions: { expiresIn: '15m' },
      }),
    }),
    TypeOrmModule.forFeature([RefreshToken]),
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const limit = configService.get<number>('rateLimit.authPerMinute') ?? 5;
        return [
          { name: 'ip', ttl: 60_000, limit },
          {
            name: 'account',
            ttl: 60_000,
            limit,
            skipIf: (context) => !accountTracker(context.switchToHttp().getRequest()),
            getTracker: (request) => accountTracker(request) ?? 'unknown',
          },
        ];
      },
    }),
    UsersModule,
    MailModule,
  ],
  controllers: [AuthController, TwoFactorController],
  providers: [AuthService, TwoFactorService, JwtStrategy],
  exports: [AuthService, JwtStrategy, JwtModule],
})
export class AuthModule {}
