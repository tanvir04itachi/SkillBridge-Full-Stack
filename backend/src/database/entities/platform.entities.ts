import { Entity } from 'typeorm';

import {
  Bool,
  CreatedAt,
  Int,
  Json,
  KeyColumn,
  SerialId,
  Text,
  Timestamp,
} from '@/database/columns';

@Entity('platform_settings')
export class PlatformSetting {
  @KeyColumn(60) key!: string;
  @Json() value!: unknown;
  @Text({ nullable: true }) updatedById!: string | null;
  @Timestamp() updatedAt!: Date;
}

export type QueueStatus = 'PENDING' | 'DONE' | 'DEAD';

@Entity('job_queue')
export class QueueItem {
  @SerialId('QUE', 'queue') id!: string;
  @Text() type!: string;
  @Json() payload!: Record<string, unknown>;
  @Text({ default: 'PENDING' }) status!: QueueStatus;
  @Timestamp() runAt!: Date;
  @Int({ default: 0 }) attempts!: number;
  @Text({ nullable: true }) lastError!: string | null;
  @Timestamp({ nullable: true }) finishedAt!: Date | null;
  @CreatedAt() createdAt!: Date;
}

@Entity('notifications')
export class Notification {
  @SerialId('NTF', 'notification') id!: string;
  @Text() userId!: string;
  @Text() type!: string;
  @Json() data!: Record<string, unknown>;
  @Timestamp({ nullable: true }) readAt!: Date | null;
  @CreatedAt() createdAt!: Date;
}

@Entity('notification_preferences')
export class NotificationPreference {
  @KeyColumn() userId!: string;
  @KeyColumn() category!: string;
  @Bool() inApp!: boolean;
  @Bool() email!: boolean;
}

@Entity('user_blocks')
export class UserBlock {
  @KeyColumn() blockerId!: string;
  @KeyColumn() blockedId!: string;
  @CreatedAt() createdAt!: Date;
}
