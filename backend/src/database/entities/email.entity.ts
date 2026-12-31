import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
} from 'typeorm';

import { User } from '@/database/entities/user.entity';

@Entity({ name: 'emails' })
@Index('idx_emails_created_at', ['createdAt'])
export class Email {
  @PrimaryColumn({
    type: 'varchar',
    length: 20,
    default: () => "skillbridge_next_id('EML', 'skillbridge_email_seq'::regclass)",
  })
  id!: string;

  @Column({ name: 'user_id', type: 'varchar', length: 20, nullable: true })
  userId!: string | null;

  @ManyToOne(() => User, (user) => user.emails, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'user_id' })
  user!: User | null;

  @Column({ name: 'recipient_email', type: 'varchar', length: 320 })
  recipientEmail!: string;

  @Column({ type: 'varchar', length: 200 })
  subject!: string;

  @Column({ type: 'varchar', length: 100 })
  template!: string;

  @Column({ type: 'text' })
  body!: string;

  @Column({ name: 'sent_at', type: 'timestamptz' })
  sentAt!: Date;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}
