import { Inject, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { MoreThan, Repository } from 'typeorm';

import {
  CursorPage,
  CursorPageQueryDto,
  decodeCursor,
  toCursorPage,
} from '@/common/pagination/cursor-page';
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

  async countSince(userId: string, template: string, since: Date): Promise<number> {
    return this.emailRepository.count({ where: { userId, template, sentAt: MoreThan(since) } });
  }

  async listInbox({ cursor, limit }: CursorPageQueryDto): Promise<CursorPage<Email>> {
    const query = this.emailRepository
      .createQueryBuilder('email')
      .orderBy('email.sentAt', 'DESC')
      .addOrderBy('email.id', 'DESC')
      .take(limit + 1);
    if (cursor) {
      const { at, id } = decodeCursor(cursor);
      query.where('(email.sent_at, email.id) < (:at, :id)', { at, id });
    }
    return toCursorPage(await query.getMany(), limit, (email) => ({
      at: email.sentAt,
      id: email.id,
    }));
  }
}
