import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';

import { VerificationStatus } from '@/common/enums/verification-status.enum';
import { StoredFile } from '@/database/entities/stored-file.entity';
import { University } from '@/database/entities/university.entity';
import { User } from '@/database/entities/user.entity';

@Entity({ name: 'verification_requests' })
export class VerificationRequest {
  @PrimaryColumn({
    type: 'varchar',
    length: 20,
    default: () => "skillbridge_next_id('VER', 'skillbridge_verification_seq'::regclass)",
  })
  id!: string;

  @Column({ name: 'user_id', type: 'varchar', length: 20 })
  userId!: string;

  @ManyToOne(() => User, (user) => user.verificationRequests, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user!: User;

  @Column({ name: 'university_id', type: 'varchar', length: 20 })
  universityId!: string;

  @ManyToOne(() => University, (university) => university.verificationRequests, {
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'university_id' })
  university!: University;

  @Column({ name: 'student_id_number', type: 'varchar', length: 100 })
  studentIdNumber!: string;

  @Column({ name: 'graduation_date', type: 'date', nullable: true })
  graduationDate!: string | null;

  @Column({ name: 'document_file_id', type: 'varchar', length: 20, nullable: true })
  documentFileId!: string | null;

  @ManyToOne(() => StoredFile, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'document_file_id' })
  documentFile?: StoredFile | null;

  @Column({ name: 'domain_match', type: 'boolean', default: false })
  domainMatch!: boolean;

  @Column({ type: 'varchar', length: 20, default: VerificationStatus.PENDING })
  status!: VerificationStatus;

  @Column({ name: 'rejection_reason', type: 'varchar', length: 1000, nullable: true })
  rejectionReason!: string | null;

  @Column({ name: 'reviewed_by_id', type: 'varchar', length: 20, nullable: true })
  reviewedById!: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'reviewed_by_id' })
  reviewedBy!: User | null;

  @Column({ name: 'attempt_number', type: 'integer', default: 1 })
  attemptNumber!: number;

  @Column({ name: 'submitted_at', type: 'timestamptz' })
  submittedAt!: Date;

  @Column({ name: 'reviewed_at', type: 'timestamptz', nullable: true })
  reviewedAt!: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
