import { Injectable, NotFoundException, OnModuleInit } from '@nestjs/common';
import { DataSource, EntityManager, In, IsNull } from 'typeorm';

import { sqlPage, SqlParams } from '@/common/database/sql';
import { CursorPage, CursorPageQueryDto } from '@/common/pagination/cursor-page';
import { Notification, NotificationPreference } from '@/database/entities/platform.entities';
import { User } from '@/database/entities/user.entity';
import { MailService } from '@/mail/mail.service';
import {
  NOTIFICATION_CATEGORIES,
  NOTIFICATION_TYPES,
  NotificationCategory,
  renderTitle,
} from '@/notifications/notification-types';
import { DomainEvent, DomainEvents } from '@/platform/domain-events.service';
import { QueueService } from '@/platform/queue.service';

const MAIL_QUEUE = 'notification-mail';

export interface NotificationView {
  id: string;
  type: string;
  category: NotificationCategory;
  title: string;
  data: Record<string, unknown>;
  readAt: Date | null;
  createdAt: Date;
}

export interface PreferenceView {
  category: NotificationCategory;
  inApp: boolean;
  email: boolean;
}

export type NotificationListener = (userId: string, notification: NotificationView) => void;

@Injectable()
export class NotificationsService implements OnModuleInit {
  private readonly listeners: NotificationListener[] = [];

  constructor(
    private readonly dataSource: DataSource,
    private readonly domainEvents: DomainEvents,
    private readonly queueService: QueueService,
    private readonly mailService: MailService,
  ) {}

  onModuleInit(): void {
    this.domainEvents.subscribe((manager, event) => this.deliver(manager, event));
    this.queueService.register(MAIL_QUEUE, async (manager, payload) => {
      const user = await manager.findOne(User, { where: { id: String(payload.userId) } });
      if (!user) return;
      const title = String(payload.title);
      await this.mailService.send({
        userId: user.id,
        recipientEmail: user.email,
        subject: title.slice(0, 200),
        template: String(payload.type),
        body: `Hello ${user.fullName},\n\n${title}.\n\nSign in to SkillBridge to see the details.`,
      });
    });
  }

  /** Called after a notification is saved, for live updates. */
  onDelivered(listener: NotificationListener): void {
    this.listeners.push(listener);
  }

  async list(
    userId: string,
    page: CursorPageQueryDto,
  ): Promise<{ data: NotificationView[]; meta: CursorPage<unknown>['meta'] & { unread: number } }> {
    const params = new SqlParams();
    const [result, unread] = await Promise.all([
      sqlPage<Notification>(
        this.dataSource,
        {
          fields: 'n.id, n.type, n.data, n.read_at, n.created_at',
          from: 'notifications n',
          where: [`n.user_id = ${params.add(userId)}`],
          params,
          at: 'n.created_at',
          id: 'n.id',
        },
        page,
      ),
      this.dataSource.getRepository(Notification).countBy({ userId, readAt: IsNull() }),
    ]);
    return { data: result.data.map(toView), meta: { ...result.meta, unread } };
  }

  async markRead(userId: string, id: string): Promise<void> {
    const repository = this.dataSource.getRepository(Notification);
    if (!(await repository.existsBy({ id, userId }))) {
      throw new NotFoundException('Notification not found.');
    }
    await repository.update({ id, userId, readAt: IsNull() }, { readAt: new Date() });
  }

  async markAllRead(userId: string): Promise<number> {
    const result = await this.dataSource
      .getRepository(Notification)
      .update({ userId, readAt: IsNull() }, { readAt: new Date() });
    return result.affected ?? 0;
  }

  async getPreferences(userId: string): Promise<PreferenceView[]> {
    const saved = await this.dataSource.getRepository(NotificationPreference).findBy({ userId });
    return NOTIFICATION_CATEGORIES.map((category) => {
      const row = saved.find((item) => item.category === category);
      return { category, inApp: row?.inApp ?? true, email: row?.email ?? true };
    });
  }

  async updatePreferences(userId: string, changes: PreferenceView[]): Promise<PreferenceView[]> {
    await this.dataSource.getRepository(NotificationPreference).upsert(
      changes.map(({ category, inApp, email }) => ({ userId, category, inApp, email })),
      ['userId', 'category'],
    );
    return this.getPreferences(userId);
  }

  private async deliver(
    manager: EntityManager,
    event: DomainEvent,
  ): Promise<(() => void) | undefined> {
    const type = NOTIFICATION_TYPES[event.type];
    if (!type) return undefined;

    const disabled = await manager.findBy(NotificationPreference, {
      userId: In(event.userIds),
      category: type.category,
    });
    const delivered: Array<{ userId: string; view: NotificationView }> = [];
    for (const userId of event.userIds) {
      const preference = disabled.find((item) => item.userId === userId);
      // Account notices, such as warnings, always appear in the application.
      if (type.category === 'ACCOUNT' || preference?.inApp !== false) {
        const saved = await this.save(manager, userId, event);
        if (saved) delivered.push({ userId, view: toView(saved) });
      }
      if (type.email && preference?.email !== false) {
        await this.queueService.add(manager, MAIL_QUEUE, {
          userId,
          type: event.type,
          title: renderTitle(event.type, event.data),
        });
      }
    }
    return () =>
      delivered.forEach(({ userId, view }) =>
        this.listeners.forEach((listener) => listener(userId, view)),
      );
  }

  private async save(
    manager: EntityManager,
    userId: string,
    event: DomainEvent,
  ): Promise<Notification | null> {
    const repository = manager.getRepository(Notification);
    // One unread notice per conversation is enough, however many messages arrive.
    if (event.type === 'message.received') {
      const unread = await repository
        .createQueryBuilder('n')
        .where('n.user_id = :userId AND n.type = :type AND n.read_at IS NULL', {
          userId,
          type: event.type,
        })
        .andWhere("n.data ->> 'conversationId' = :conversationId", {
          conversationId: event.data.conversationId,
        })
        .getExists();
      if (unread) return null;
    }
    return repository.save(repository.create({ userId, type: event.type, data: event.data }));
  }
}

function toView(notification: Notification): NotificationView {
  return {
    id: notification.id,
    type: notification.type,
    category: NOTIFICATION_TYPES[notification.type]?.category ?? 'ACCOUNT',
    title: renderTitle(notification.type, notification.data),
    data: notification.data,
    readAt: notification.readAt ?? null,
    createdAt: notification.createdAt,
  };
}
