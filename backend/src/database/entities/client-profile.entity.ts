import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  OneToOne,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';

import { User } from '@/database/entities/user.entity';

@Entity({ name: 'client_profiles' })
export class ClientProfile {
  @PrimaryColumn({ name: 'user_id', type: 'varchar', length: 20 })
  userId!: string;

  @OneToOne(() => User, (user) => user.clientProfile, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user!: User;

  @Column({ name: 'organization_name', type: 'varchar', length: 200 })
  organizationName!: string;

  @Column({ name: 'organization_type', type: 'varchar', length: 80, nullable: true })
  organizationType!: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  website!: string | null;

  @Column({ name: 'contact_person', type: 'varchar', length: 160, nullable: true })
  contactPerson!: string | null;

  @Column({ type: 'varchar', length: 1000, nullable: true })
  biography!: string | null;

  @Column({ name: 'rating_average', type: 'numeric', precision: 3, scale: 2, default: 0 })
  ratingAverage!: number;

  @Column({ name: 'rating_count', type: 'integer', default: 0 })
  ratingCount!: number;

  @Column({ name: 'completed_contract_count', type: 'integer', default: 0 })
  completedContractCount!: number;

  @Column({ name: 'hidden_at', type: 'timestamptz', nullable: true })
  hiddenAt!: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
