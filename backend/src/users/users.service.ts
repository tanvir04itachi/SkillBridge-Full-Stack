import { Injectable, UnauthorizedException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';

import { Role } from '@/common/enums/role.enum';
import { UserStatus } from '@/common/enums/user-status.enum';
import { User } from '@/database/entities/user.entity';

export interface PublicUser {
  id: string;
  email: string;
  fullName: string;
  role: Role;
  status: UserStatus;
  organizationName: string | null;
  emailConfirmedAt: Date | null;
  verifiedAt: Date | null;
  createdAt: Date;
}

export const MAX_FAILED_LOGINS = 6;
export const LOCK_MINUTES = 15;

@Injectable()
export class UsersService {
  constructor(@InjectRepository(User) private readonly userRepository: Repository<User>) {}

  normalizeEmail(email: string): string {
    return email.trim().toLowerCase();
  }

  async findById(id: string): Promise<User | null> {
    return this.userRepository.findOne({ where: { id } });
  }

  async findByIdWithStudentProfile(id: string): Promise<User | null> {
    return this.userRepository.findOne({ where: { id }, relations: { studentProfile: true } });
  }

  /** Locks the account row until the caller's transaction ends. */
  async findByIdForUpdate(manager: EntityManager, id: string): Promise<User | null> {
    return manager.getRepository(User).findOne({
      where: { id },
      lock: { mode: 'pessimistic_write' },
    });
  }

  async findByEmail(email: string, withDeleted = false): Promise<User | null> {
    return this.userRepository.findOne({
      where: { email: this.normalizeEmail(email) },
      withDeleted,
    });
  }

  async findByEmailWithPassword(email: string): Promise<User | null> {
    return this.userRepository
      .createQueryBuilder('user')
      .addSelect('user.passwordHash')
      .where('LOWER(user.email) = LOWER(:email)', { email: this.normalizeEmail(email) })
      .getOne();
  }

  async findByEmailConfirmationHash(hash: string): Promise<User | null> {
    return this.userRepository.findOne({ where: { emailConfirmationTokenHash: hash } });
  }

  async create(user: Partial<User>, manager?: EntityManager): Promise<User> {
    const repository = manager?.getRepository(User) ?? this.userRepository;
    return repository.save(repository.create(user));
  }

  async save(user: User, manager?: EntityManager): Promise<User> {
    return (manager?.getRepository(User) ?? this.userRepository).save(user);
  }

  /**
   * Counts a failed login within a one-hour window and locks the account at the limit.
   * The single UPDATE keeps the count correct when attempts arrive at the same time.
   * Returns true when this attempt caused the lock.
   */
  async recordFailedLogin(userId: string): Promise<boolean> {
    const [rows] = (await this.userRepository.query(
      `UPDATE "users" SET
         "failed_login_count" = CASE WHEN next.count >= $2 THEN 0 ELSE next.count END,
         "first_failed_login_at" = CASE
           WHEN next.count >= $2 THEN NULL
           WHEN next.count = 1 THEN now()
           ELSE "first_failed_login_at" END,
         "locked_until" = CASE
           WHEN next.count >= $2 THEN now() + make_interval(mins => $3)
           ELSE "locked_until" END
       FROM (
         SELECT "id", CASE
           WHEN "first_failed_login_at" > now() - interval '1 hour' THEN "failed_login_count" + 1
           ELSE 1 END AS count
         FROM "users" WHERE "id" = $1 FOR UPDATE
       ) AS next
       WHERE "users"."id" = next."id"
       RETURNING next.count >= $2 AS "locked"`,
      [userId, MAX_FAILED_LOGINS, LOCK_MINUTES],
    )) as [Array<{ locked: boolean }>, number];
    return rows[0]?.locked ?? false;
  }

  async recordSuccessfulLogin(userId: string): Promise<void> {
    await this.userRepository.update(
      { id: userId },
      {
        failedLoginCount: 0,
        firstFailedLoginAt: null,
        lockedUntil: null,
        lastLoginAt: new Date(),
      },
    );
  }

  /** Invalidates every access token already issued to the account. */
  async invalidateAccessTokens(userId: string, manager?: EntityManager): Promise<void> {
    await (manager?.getRepository(User) ?? this.userRepository).increment(
      { id: userId },
      'tokenVersion',
      1,
    );
  }

  /**
   * Replaces the password and consumes the reset token in one statement, so a token works once.
   * Returns the account ID, or null when the token is unknown, used or expired.
   */
  async consumePasswordReset(
    manager: EntityManager,
    tokenHash: string,
    passwordHash: string,
  ): Promise<string | null> {
    const result = await manager
      .createQueryBuilder()
      .update(User)
      .set({
        passwordHash,
        passwordResetTokenHash: null,
        passwordResetExpiresAt: null,
        failedLoginCount: 0,
        firstFailedLoginAt: null,
        lockedUntil: null,
        tokenVersion: () => '"token_version" + 1',
      })
      .where('"password_reset_token_hash" = :tokenHash', { tokenHash })
      .andWhere('"password_reset_expires_at" > now()')
      .andWhere('"deleted_at" IS NULL')
      .returning('id')
      .execute();
    return (result.raw as Array<{ id: string }>)[0]?.id ?? null;
  }

  toPublicUser(user: User): PublicUser {
    return {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      status: user.status,
      organizationName: user.organizationName,
      emailConfirmedAt: user.emailConfirmedAt,
      verifiedAt: user.verifiedAt,
      createdAt: user.createdAt,
    };
  }

  async getMe(userId: string): Promise<PublicUser> {
    return this.toPublicUser(await this.requireById(userId));
  }

  async updateMe(userId: string, changes: { fullName?: string }): Promise<PublicUser> {
    if (changes.fullName !== undefined) {
      await this.userRepository.update({ id: userId }, { fullName: changes.fullName });
    }
    return this.getMe(userId);
  }

  private async requireById(userId: string): Promise<User> {
    const user = await this.findById(userId);
    if (!user) throw new UnauthorizedException('Account is not available.');
    return user;
  }
}
