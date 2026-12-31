import { Column, Entity, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';

import { User } from '@/database/entities/user.entity';

export type PolicyName = 'TERMS' | 'PRIVACY';

@Entity({ name: 'policy_acceptances' })
export class PolicyAcceptance {
  @PrimaryColumn({ name: 'user_id', type: 'varchar', length: 20 })
  userId!: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user?: User;

  @PrimaryColumn({ type: 'varchar', length: 20 })
  policy!: PolicyName;

  @PrimaryColumn({ type: 'varchar', length: 20 })
  version!: string;

  @Column({ name: 'accepted_at', type: 'timestamptz' })
  acceptedAt!: Date;
}
