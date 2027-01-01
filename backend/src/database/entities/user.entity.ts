import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  OneToMany,
  OneToOne,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';

import { Role } from '@/common/enums/role.enum';
import { UserStatus } from '@/common/enums/user-status.enum';
import { AuditLog } from '@/database/entities/audit-log.entity';
import { ClientProfile } from '@/database/entities/client-profile.entity';
import { Email } from '@/database/entities/email.entity';
import { RefreshToken } from '@/database/entities/refresh-token.entity';
import { StudentProfile } from '@/database/entities/student-profile.entity';
import { VerificationRequest } from '@/database/entities/verification-request.entity';

@Entity({ name: 'users' })
@Index('uq_users_email_lower', ['email'], { unique: true })
export class User {
  @PrimaryColumn({ type: 'varchar', length: 20, default: () => "'AUTO'" })
  id!: string;

  @Column({ type: 'varchar', length: 320 })
  email!: string;

  @Column({ name: 'password_hash', type: 'varchar', length: 255, select: false })
  passwordHash!: string;

  @Column({ name: 'full_name', type: 'varchar', length: 160 })
  fullName!: string;

  @Column({ type: 'varchar', length: 20 })
  role!: Role;

  @Column({ type: 'varchar', length: 30 })
  status!: UserStatus;

  @Column({ name: 'organization_name', type: 'varchar', length: 200, nullable: true })
  organizationName!: string | null;

  @Column({ name: 'email_confirmed_at', type: 'timestamptz', nullable: true })
  emailConfirmedAt!: Date | null;

  @Column({ name: 'verified_at', type: 'timestamptz', nullable: true })
  verifiedAt!: Date | null;

  @Column({ name: 'failed_login_count', type: 'integer', default: 0 })
  failedLoginCount!: number;

  @Column({ name: 'first_failed_login_at', type: 'timestamptz', nullable: true })
  firstFailedLoginAt!: Date | null;

  @Column({ name: 'locked_until', type: 'timestamptz', nullable: true })
  lockedUntil!: Date | null;

  @Column({ name: 'email_confirmation_token_hash', type: 'varchar', length: 128, nullable: true })
  emailConfirmationTokenHash!: string | null;

  @Column({ name: 'email_confirmation_expires_at', type: 'timestamptz', nullable: true })
  emailConfirmationExpiresAt!: Date | null;

  @Column({ name: 'password_reset_token_hash', type: 'varchar', length: 128, nullable: true })
  passwordResetTokenHash!: string | null;

  @Column({ name: 'password_reset_expires_at', type: 'timestamptz', nullable: true })
  passwordResetExpiresAt!: Date | null;

  /** Incremented to invalidate every access token issued before the change. */
  @Column({ name: 'token_version', type: 'integer', default: 0 })
  tokenVersion!: number;

  /** Encrypted with AES-256-GCM. Two-factor login is active only when `totpEnabledAt` is set. */
  @Column({ name: 'totp_secret', type: 'varchar', length: 255, nullable: true, select: false })
  totpSecret!: string | null;

  @Column({ name: 'totp_enabled_at', type: 'timestamptz', nullable: true })
  totpEnabledAt!: Date | null;

  /** Restored when a suspension ends. */
  @Column({ name: 'status_before_suspension', type: 'varchar', length: 30, nullable: true })
  statusBeforeSuspension!: UserStatus | null;

  @Column({ name: 'anonymised_at', type: 'timestamptz', nullable: true })
  anonymisedAt!: Date | null;

  @Column({ name: 'last_login_at', type: 'timestamptz', nullable: true })
  lastLoginAt!: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;

  @DeleteDateColumn({ name: 'deleted_at', type: 'timestamptz', nullable: true })
  deletedAt!: Date | null;

  @OneToOne(() => StudentProfile, (profile) => profile.user)
  studentProfile?: StudentProfile;

  @OneToOne(() => ClientProfile, (profile) => profile.user)
  clientProfile?: ClientProfile;

  @OneToMany(() => RefreshToken, (session) => session.user)
  sessions?: RefreshToken[];

  @OneToMany(() => VerificationRequest, (request) => request.user)
  verificationRequests?: VerificationRequest[];

  @OneToMany(() => Email, (email) => email.user)
  emails?: Email[];

  @OneToMany(() => AuditLog, (auditLog) => auditLog.actor)
  auditLogs?: AuditLog[];
}
