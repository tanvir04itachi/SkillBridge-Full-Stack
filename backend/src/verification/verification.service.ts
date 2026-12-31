import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { Role } from '@/common/enums/role.enum';
import { UserStatus } from '@/common/enums/user-status.enum';
import { VerificationStatus } from '@/common/enums/verification-status.enum';
import { AuditLog } from '@/database/entities/audit-log.entity';
import { StudentProfile } from '@/database/entities/student-profile.entity';
import { VerificationRequest } from '@/database/entities/verification-request.entity';
import { UniversitiesService } from '@/universities/universities.service';
import { UsersService } from '@/users/users.service';
import { CreateVerificationRequestDto } from '@/verification/dto/create-verification-request.dto';
import {
  UNIVERSITY_VERIFICATION_PORT,
  UniversityVerificationPort,
} from '@/verification/mock-university-verification.port';

@Injectable()
export class VerificationService {
  constructor(
    @InjectRepository(VerificationRequest)
    private readonly verificationRepository: Repository<VerificationRequest>,
    @InjectRepository(StudentProfile)
    private readonly studentProfileRepository: Repository<StudentProfile>,
    @InjectRepository(AuditLog)
    private readonly auditRepository: Repository<AuditLog>,
    private readonly universitiesService: UniversitiesService,
    private readonly usersService: UsersService,
    @Inject(UNIVERSITY_VERIFICATION_PORT)
    private readonly universityVerification: UniversityVerificationPort,
  ) {}

  async create(userId: string, dto: CreateVerificationRequestDto): Promise<VerificationRequest> {
    const user = await this.usersService.findById(userId);
    if (!user || user.role !== Role.STUDENT) {
      throw new BadRequestException('Only student accounts can submit verification.');
    }

    if (user.status !== UserStatus.PENDING_VERIFICATION && user.status !== UserStatus.REJECTED) {
      throw new ConflictException('This account cannot submit verification in its current state.');
    }

    const activeRequest = await this.verificationRepository.findOne({
      where: { userId, status: VerificationStatus.PENDING },
    });
    if (activeRequest) {
      throw new ConflictException('A verification request is already pending.');
    }

    const university = await this.universitiesService.findById(dto.universityId);
    if (!university) {
      throw new NotFoundException('University not found.');
    }

    const mockResult = await this.universityVerification.verifyStudentId({
      studentIdNumber: dto.studentIdNumber,
      universityName: university.name,
    });

    const profile = await this.studentProfileRepository.findOne({ where: { userId } });
    const emailDomain = user.email.split('@')[1]?.toLowerCase() ?? '';
    const domainMatch = university.domains.some((domain) => domain.toLowerCase() === emailDomain);

    const previousRejected = await this.verificationRepository.findOne({
      where: { userId, status: VerificationStatus.REJECTED },
      order: { attemptNumber: 'DESC' },
    });
    const attemptNumber = (previousRejected?.attemptNumber ?? 0) + 1;
    if (attemptNumber > 2) {
      throw new ConflictException('Only one resubmission is allowed after a rejection.');
    }

    const request = this.verificationRepository.create({
      userId,
      universityId: university.id,
      studentIdNumber: dto.studentIdNumber.trim(),
      documentReference: dto.documentReference?.trim() ?? null,
      domainMatch,
      status: VerificationStatus.PENDING,
      rejectionReason: mockResult.acceptedFormat ? null : mockResult.reason,
      reviewedById: null,
      attemptNumber,
      submittedAt: new Date(),
    });
    const saved = await this.verificationRepository.save(request);

    if (profile) {
      profile.universityId = university.id;
      await this.studentProfileRepository.save(profile);
    }

    return saved;
  }

  async current(userId: string): Promise<VerificationRequest | null> {
    return this.verificationRepository.findOne({
      where: { userId },
      relations: { university: true },
      order: { createdAt: 'DESC' },
    });
  }

  async resubmit(
    userId: string,
    requestId: string,
    dto: CreateVerificationRequestDto,
  ): Promise<VerificationRequest> {
    const request = await this.verificationRepository.findOne({ where: { id: requestId, userId } });
    if (!request) {
      throw new NotFoundException('Verification request not found.');
    }
    if (request.status !== VerificationStatus.REJECTED) {
      throw new ConflictException('Only rejected verification requests can be resubmitted.');
    }
    return this.create(userId, dto);
  }

  async listQueue(): Promise<VerificationRequest[]> {
    return this.verificationRepository.find({
      where: { status: VerificationStatus.PENDING },
      relations: { user: true, university: true },
      order: { submittedAt: 'ASC' },
    });
  }

  async approve(requestId: string, reviewerId: string): Promise<VerificationRequest> {
    const request = await this.getRequest(requestId);
    if (request.status !== VerificationStatus.PENDING) {
      throw new ConflictException('Only pending requests can be approved.');
    }

    const user = await this.usersService.findById(request.userId);
    if (!user) throw new NotFoundException('Student account not found.');

    request.status = VerificationStatus.APPROVED;
    request.reviewedById = reviewerId;
    request.reviewedAt = new Date();
    request.rejectionReason = null;
    user.status = UserStatus.ACTIVE;
    user.verifiedAt = new Date();
    await this.usersService.save(user);
    const saved = await this.verificationRepository.save(request);

    await this.auditRepository.save(
      this.auditRepository.create({
        actorId: reviewerId,
        action: 'VERIFICATION_APPROVED',
        entityType: 'verification_request',
        entityId: request.id,
        beforeValues: { status: VerificationStatus.PENDING },
        afterValues: { status: VerificationStatus.APPROVED, userId: request.userId },
        ipAddress: null,
      }),
    );

    return saved;
  }

  async reject(
    requestId: string,
    reviewerId: string,
    reason: string,
  ): Promise<VerificationRequest> {
    const request = await this.getRequest(requestId);
    if (request.status !== VerificationStatus.PENDING) {
      throw new ConflictException('Only pending requests can be rejected.');
    }

    const user = await this.usersService.findById(request.userId);
    if (!user) throw new NotFoundException('Student account not found.');

    request.status = VerificationStatus.REJECTED;
    request.reviewedById = reviewerId;
    request.reviewedAt = new Date();
    request.rejectionReason = reason.trim();
    user.status = UserStatus.REJECTED;
    user.verifiedAt = null;
    await this.usersService.save(user);
    const saved = await this.verificationRepository.save(request);

    await this.auditRepository.save(
      this.auditRepository.create({
        actorId: reviewerId,
        action: 'VERIFICATION_REJECTED',
        entityType: 'verification_request',
        entityId: request.id,
        beforeValues: { status: VerificationStatus.PENDING },
        afterValues: { status: VerificationStatus.REJECTED, reason: reason.trim() },
        ipAddress: null,
      }),
    );

    return saved;
  }

  private async getRequest(requestId: string): Promise<VerificationRequest> {
    const request = await this.verificationRepository.findOne({
      where: { id: requestId },
      relations: { user: true, university: true },
    });
    if (!request) throw new NotFoundException('Verification request not found.');
    return request;
  }
}
