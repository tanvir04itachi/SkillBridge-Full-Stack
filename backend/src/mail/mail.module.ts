import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { Email } from '@/database/entities/email.entity';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MailController } from '@/mail/mail.controller';
import { MockMailAdapter } from '@/mail/mock-mail.adapter';
import { NodemailerMailAdapter } from '@/mail/nodemailer-mail.adapter';
import { MAIL_PORT } from '@/mail/ports/mail.port';
import { MailService } from '@/mail/mail.service';

@Module({
  imports: [ConfigModule, TypeOrmModule.forFeature([Email])],
  controllers: [MailController],
  providers: [
    MailService,
    MockMailAdapter,
    NodemailerMailAdapter,
    {
      provide: MAIL_PORT,
      inject: [ConfigService, MockMailAdapter, NodemailerMailAdapter],
      useFactory: (
        configService: ConfigService,
        mockMailAdapter: MockMailAdapter,
        nodemailerMailAdapter: NodemailerMailAdapter,
      ) =>
        configService.get<string>('mail.mode') === 'smtp' ? nodemailerMailAdapter : mockMailAdapter,
    },
  ],
  exports: [MailService, MAIL_PORT],
})
export class MailModule {}
