import { Inject, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { Email } from '@/database/entities/email.entity';
import { MAIL_PORT, MailMessage, MailPort } from '@/mail/ports/mail.port';

@Injectable()
export class MailService {
  constructor(
    @Inject(MAIL_PORT) private readonly mailPort: MailPort,
    @InjectRepository(Email) private readonly emailRepository: Repository<Email>,
  ) {}

  async send(message: MailMessage): Promise<void> {
    await this.mailPort.send(message);
  }

  async listInbox(limit = 100): Promise<Email[]> {
    return this.emailRepository.find({
      order: { createdAt: 'DESC' },
      take: Math.min(Math.max(limit, 1), 100),
    });
  }
}
