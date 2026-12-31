import { Repository } from 'typeorm';
import { validate } from 'class-validator';

import { Role } from '@/common/enums/role.enum';
import { UserStatus } from '@/common/enums/user-status.enum';
import { VerificationStatus } from '@/common/enums/verification-status.enum';
import { AuditLog } from '@/database/entities/audit-log.entity';
import { StudentProfile } from '@/database/entities/student-profile.entity';
import { University } from '@/database/entities/university.entity';
import { User } from '@/database/entities/user.entity';
import { VerificationRequest } from '@/database/entities/verification-request.entity';
import { UniversitiesService } from '@/universities/universities.service';
import { UsersService } from '@/users/users.service';
import { VerificationService } from '@/verification/verification.service';
import { UniversityVerificationPort } from '@/verification/mock-university-verification.port';
import { RejectVerificationDto } from '@/verification/dto/reject-verification.dto';

describe('VerificationService', () => {
  const user: User = {
    id: 'student-1',
    email: 'student@demo.test',
    passwordHash: 'hidden',
    fullName: 'Demo Student',
    role: Role.STUDENT,
    status: UserStatus.PENDING_VERIFICATION,
    organizationName: null,
    emailConfirmedAt: new Date(),
    verifiedAt: null,
    failedLoginCount: 0,
    lockedUntil: null,
    emailConfirmationTokenHash: null,
    emailConfirmationExpiresAt: null,
    passwordResetTokenHash: null,
    passwordResetExpiresAt: null,
    lastLoginAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    deletedAt: null,
  };
  const university: University = {
    id: 'university-1',
    name: 'Demo University',
    domains: ['demo.test'],
    isActive: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const setup = () => {
    const request: VerificationRequest = {
      id: 'request-1',
      userId: user.id,
      user,
      universityId: university.id,
      university,
      studentIdNumber: 'DEMO-0001',
      documentReference: 'demo-document',
      domainMatch: true,
      status: VerificationStatus.PENDING,
      rejectionReason: null,
      reviewedById: null,
      reviewedBy: null,
      attemptNumber: 1,
      submittedAt: new Date(),
      reviewedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    const repository = {
      findOne: jest.fn().mockResolvedValue(request),
      find: jest.fn().mockResolvedValue([request]),
      create: jest.fn((input: Partial<VerificationRequest>) => ({ ...request, ...input })),
      save: jest.fn(async (input: VerificationRequest) => input),
    } as unknown as Repository<VerificationRequest>;
    const profileRepository = {
      findOne: jest.fn().mockResolvedValue(null),
      save: jest.fn(async (input: StudentProfile) => input),
    } as unknown as Repository<StudentProfile>;
    const auditRepository = {
      create: jest.fn((input: Partial<AuditLog>) => input as AuditLog),
      save: jest.fn(async (input: AuditLog) => input),
    } as unknown as Repository<AuditLog>;
    const users = {
      findById: jest.fn().mockResolvedValue(user),
      save: jest.fn(async (input: User) => input),
    } as unknown as UsersService;
    const universities = {
      findById: jest.fn().mockResolvedValue(university),
    } as unknown as UniversitiesService;
    const mockPort: UniversityVerificationPort = {
      verifyStudentId: jest.fn().mockResolvedValue({ acceptedFormat: true, reason: 'accepted' }),
    };
    return {
      service: new VerificationService(
        repository,
        profileRepository,
        auditRepository,
        universities,
        users,
        mockPort,
      ),
      repository,
      users,
    };
  };

  it('approves a pending verification and activates the student', async () => {
    const { service, users, repository } = setup();
    const result = await service.approve('request-1', 'admin-1');

    expect(result.status).toBe(VerificationStatus.APPROVED);
    expect(user.status).toBe(UserStatus.ACTIVE);
    expect(user.verifiedAt).toBeInstanceOf(Date);
    expect(users.save).toHaveBeenCalled();
    expect(repository.save).toHaveBeenCalled();
  });

  it('rejects a pending verification with a recorded reason', async () => {
    const { service } = setup();
    const result = await service.reject('request-1', 'admin-1', 'The demo ID is invalid.');

    expect(result.status).toBe(VerificationStatus.REJECTED);
    expect(result.rejectionReason).toBe('The demo ID is invalid.');
    expect(user.status).toBe(UserStatus.REJECTED);
  });

  it('requires a rejection reason at the request-validation boundary', async () => {
    const errors = await validate(Object.assign(new RejectVerificationDto(), { reason: '' }));
    expect(errors.some((error) => error.property === 'reason')).toBe(true);
  });
});
