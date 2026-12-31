import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import nodemailer, { Transporter } from 'nodemailer';
import { Repository } from 'typeorm';

import { Email } from '@/database/entities/email.entity';
import { MailMessage, MailPort } from '@/mail/ports/mail.port';

@Injectable()
export class NodemailerMailAdapter implements MailPort {
  private readonly transporter: Transporter;

  constructor(
    private readonly configService: ConfigService,
    @InjectRepository(Email) private readonly emailRepository: Repository<Email>,
  ) {
    const host = configService.get<string>('mail.host') ?? 'smtp.gmail.com';
    const port = configService.get<number>('mail.port') ?? 587;
    const user = configService.get<string>('mail.user') ?? '';
    const password = configService.get<string>('mail.password') ?? '';
    const secure = configService.get<boolean>('mail.secure') ?? false;

    this.transporter = nodemailer.createTransport({
      host,
      port,
      secure,
      auth: user && password ? { user, pass: password } : undefined,
      tls: { minVersion: 'TLSv1.2' },
    });
  }

  async send(message: MailMessage): Promise<void> {
    const user = this.configService.get<string>('mail.user') ?? '';
    const password = this.configService.get<string>('mail.password') ?? '';
    const from = this.configService.get<string>('mail.from') || user;

    if (!user || !password || !from) {
      throw new ServiceUnavailableException(
        'SMTP mail is enabled but MAIL_USER, MAIL_PASS and MAIL_FROM are not configured.',
      );
    }

    await this.transporter.sendMail({
      from,
      to: message.recipientEmail,
      subject: message.subject,
      text: message.body,
    });

    await this.emailRepository.save(
      this.emailRepository.create({
        userId: message.userId ?? null,
        recipientEmail: message.recipientEmail,
        subject: message.subject,
        template: message.template,
        // The real message contains single-use links, so only the simulated inbox keeps the text.
        body: 'Sent by SMTP. The message text is not stored.',
        sentAt: new Date(),
      }),
    );
  }
}
