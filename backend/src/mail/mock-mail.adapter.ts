import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { Email } from '@/database/entities/email.entity';
import { MailMessage, MailPort } from '@/mail/ports/mail.port';

@Injectable()
export class MockMailAdapter implements MailPort {
  constructor(@InjectRepository(Email) private readonly emailRepository: Repository<Email>) {}

  async send(message: MailMessage): Promise<void> {
    const email = this.emailRepository.create({
      userId: message.userId ?? null,
      recipientEmail: message.recipientEmail,
      subject: message.subject,
      template: message.template,
      body: message.body,
      sentAt: new Date(),
    });

    await this.emailRepository.save(email);
  }
}
