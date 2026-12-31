import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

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

@Injectable()
export class UsersService {
  constructor(@InjectRepository(User) private readonly userRepository: Repository<User>) {}

  normalizeEmail(email: string): string {
    return email.trim().toLowerCase();
  }

  async findById(id: string): Promise<User | null> {
    return this.userRepository.findOne({ where: { id } });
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

  async findByPasswordResetHash(hash: string): Promise<User | null> {
    return this.userRepository.findOne({ where: { passwordResetTokenHash: hash } });
  }

  async create(user: Partial<User>): Promise<User> {
    return this.userRepository.save(this.userRepository.create(user));
  }

  async save(user: User): Promise<User> {
    return this.userRepository.save(user);
  }

  async toPublicUser(user: User): Promise<PublicUser> {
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
    const user = await this.findById(userId);
    if (!user) {
      throw new Error('Authenticated user no longer exists.');
    }

    return this.toPublicUser(user);
  }
}
