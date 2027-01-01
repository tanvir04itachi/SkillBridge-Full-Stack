import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToOne,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';

import { University } from '@/database/entities/university.entity';
import { User } from '@/database/entities/user.entity';

@Entity({ name: 'student_profiles' })
export class StudentProfile {
  @PrimaryColumn({ name: 'user_id', type: 'varchar', length: 20 })
  userId!: string;

  @OneToOne(() => User, (user) => user.studentProfile, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user!: User;

  @Column({ name: 'university_id', type: 'varchar', length: 20, nullable: true })
  universityId!: string | null;

  @ManyToOne(() => University, (university) => university.studentProfiles, { nullable: true })
  @JoinColumn({ name: 'university_id' })
  university!: University | null;

  @Column({ type: 'varchar', length: 160, nullable: true })
  programme!: string | null;

  @Column({ type: 'varchar', length: 40, nullable: true })
  batch!: string | null;

  @Column({ name: 'graduation_date', type: 'date', nullable: true })
  graduationDate!: string | null;

  @Column({ type: 'varchar', length: 1000, nullable: true })
  biography!: string | null;

  @Column({ name: 'portfolio_url', type: 'varchar', length: 500, nullable: true })
  portfolioUrl!: string | null;

  @Column({ name: 'availability_status', type: 'varchar', length: 30, default: 'AVAILABLE' })
  availabilityStatus!: string;

  @Column({ name: 'rating_average', type: 'numeric', precision: 3, scale: 2, default: 0 })
  ratingAverage!: number;

  @Column({ name: 'rating_count', type: 'integer', default: 0 })
  ratingCount!: number;

  @Column({ name: 'completed_contract_count', type: 'integer', default: 0 })
  completedContractCount!: number;

  @Column({ name: 'withdrawn_contract_count', type: 'integer', default: 0 })
  withdrawnContractCount!: number;

  @Column({ name: 'missed_deadline_count', type: 'integer', default: 0 })
  missedDeadlineCount!: number;

  /** Set by an administrator; replaces the platform limit for this student. */
  @Column({ name: 'contract_cap', type: 'integer', nullable: true })
  contractCap!: number | null;

  @Column({ name: 'hidden_at', type: 'timestamptz', nullable: true })
  hiddenAt!: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
