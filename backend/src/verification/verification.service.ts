import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Readable } from 'node:stream';
import { DataSource, EntityManager, Repository } from 'typeorm';

import { UserStatus } from '@/common/enums/user-status.enum';
import { VerificationStatus } from '@/common/enums/verification-status.enum';
import {
  CursorPage,
  CursorPageQueryDto,
  decodeCursor,
  toCursorPage,
} from '@/common/pagination/cursor-page';
import { isDuplicateError } from '@/common/utils/database-errors';
import { todayInDhaka } from '@/common/utils/dates';
import { AuditLog } from '@/database/entities/audit-log.entity';
import { StoredFile } from '@/database/entities/stored-file.entity';
import { StudentProfile } from '@/database/entities/student-profile.entity';
import { User } from '@/database/entities/user.entity';
import { VerificationRequest } from '@/database/entities/verification-request.entity';
import { FilesService, UploadedContent } from '@/files/files.service';
import { DomainEvents } from '@/platform/domain-events.service';
import { MailService } from '@/mail/mail.service';
import { UniversitiesService } from '@/universities/universities.service';
import { UsersService } from '@/users/users.service';
import { CreateVerificationRequestDto } from '@/verification/dto/create-verification-request.dto';
import {
  UNIVERSITY_VERIFICATION_PORT,
  UniversityVerificationPort,
} from '@/verification/mock-university-verification.port';
import {
  StaffVerificationView,
  toStaffVerificationView,
  toVerificationView,
  VerificationView,
} from '@/verification/verification.views';

export interface Reviewer {
  id: string;
  ipAddress: string | null;
}

@Injectable()
export class VerificationService {
  private readonly logger = new Logger(VerificationService.name);

  constructor(
    @InjectRepository(VerificationRequest)
    private readonly verificationRepository: Repository<VerificationRequest>,
    private readonly dataSource: DataSource,
    private readonly universitiesService: UniversitiesService,
    private readonly usersService: UsersService,
    private readonly filesService: FilesService,
    private readonly mailService: MailService,
    private readonly domainEvents: DomainEvents,
    @Inject(UNIVERSITY_VERIFICATION_PORT)
    private readonly universityVerification: UniversityVerificationPort,
  ) {}

  /** Submits the first request, or a new one after staff asked for re-verification. */
  async create(
    userId: string,
    dto: CreateVerificationRequestDto,
    document: UploadedContent | undefined,
  ): Promise<VerificationView> {
    return this.submit(userId, dto, document, async (_manager, user) => {
      if (user.status === UserStatus.REJECTED) {
        throw new ConflictException('Your last request was rejected. Resubmit that request.');
      }
      if (user.status !== UserStatus.PENDING_VERIFICATION) {
        throw new ConflictException(
          'This account cannot submit verification in its current state.',
        );
      }
    });
  }

  /** Each rejection allows one resubmission: only the latest request can be resubmitted. */
  async resubmit(
    userId: string,
    requestId: string,
    dto: CreateVerificationRequestDto,
    document: UploadedContent | undefined,
  ): Promise<VerificationView> {
    return this.submit(userId, dto, document, async (manager, user) => {
      const repository = manager.getRepository(VerificationRequest);
      const request = await repository.findOne({ where: { id: requestId, userId } });
      if (!request) throw new NotFoundException('Verification request not found.');

      const latest = await this.findLatest(repository, userId);
      if (
        request.status !== VerificationStatus.REJECTED ||
        latest?.id !== request.id ||
        user.status !== UserStatus.REJECTED
      ) {
        throw new ConflictException('Only your latest rejected request can be resubmitted.');
      }
    });
  }

  async current(userId: string): Promise<VerificationView | null> {
    const request = await this.findLatest(this.verificationRepository, userId);
    return request ? toVerificationView(request) : null;
  }

  async listQueue({
    cursor,
    limit,
  }: CursorPageQueryDto): Promise<CursorPage<StaffVerificationView>> {
    const query = this.verificationRepository
      .createQueryBuilder('request')
      .leftJoinAndSelect('request.user', 'user')
      .leftJoinAndSelect('request.university', 'university')
      .leftJoinAndSelect('request.documentFile', 'documentFile')
      .where('request.status = :status', { status: VerificationStatus.PENDING })
      .orderBy('request.submittedAt', 'ASC')
      .addOrderBy('request.id', 'ASC')
      .take(limit + 1);
    if (cursor) {
      const { at, id } = decodeCursor(cursor);
      query.andWhere('(request.submitted_at, request.id) > (:at, :id)', { at, id });
    }
    const page = toCursorPage(await query.getMany(), limit, (request) => ({
      at: request.submittedAt,
      id: request.id,
    }));
    return { ...page, data: page.data.map(toStaffVerificationView) };
  }

  async getForStaff(requestId: string): Promise<StaffVerificationView> {
    return toStaffVerificationView(await this.getRequest(requestId));
  }

  /** Opens the identity document and records who viewed it (LEG-07). */
  async openDocument(
    requestId: string,
    reviewer: Reviewer,
  ): Promise<{ file: StoredFile; stream: Readable }> {
    const request = await this.getRequest(requestId);
    if (!request.documentFileId) {
      throw new NotFoundException('This request has no document.');
    }
    const opened = await this.filesService.open(request.documentFileId);
    try {
      await this.audit(this.dataSource.manager, reviewer, request.id, {
        action: 'VERIFICATION_DOCUMENT_VIEWED',
        beforeValues: null,
        afterValues: { fileId: request.documentFileId },
      });
    } catch (error) {
      opened.stream.destroy();
      throw error;
    }
    return opened;
  }

  async approve(requestId: string, reviewer: Reviewer): Promise<StaffVerificationView> {
    await this.decide(requestId, reviewer, async (manager, request, user) => {
      if (!request.graduationDate || request.graduationDate < todayInDhaka()) {
        throw new ConflictException(
          'The graduation date is missing or has passed. Reject the request and ask for a new one.',
        );
      }
      request.status = VerificationStatus.APPROVED;
      request.rejectionReason = null;
      user.status = UserStatus.ACTIVE;
      user.verifiedAt = new Date();
      await manager.getRepository(StudentProfile).upsert(
        {
          userId: user.id,
          universityId: request.universityId,
          graduationDate: request.graduationDate,
        },
        ['userId'],
      );
      return {
        action: 'VERIFICATION_APPROVED',
        subject: 'Your SkillBridge account is verified',
        template: 'verification-approved',
        body: `Your student verification was approved. It is valid until ${request.graduationDate}.`,
      };
    });
    return this.getForStaff(requestId);
  }

  async reject(
    requestId: string,
    reviewer: Reviewer,
    reason: string,
  ): Promise<StaffVerificationView> {
    await this.decide(requestId, reviewer, async (_manager, request, user) => {
      request.status = VerificationStatus.REJECTED;
      request.rejectionReason = reason;
      user.status = UserStatus.REJECTED;
      user.verifiedAt = null;
      return {
        action: 'VERIFICATION_REJECTED',
        subject: 'Your SkillBridge verification needs attention',
        template: 'verification-rejected',
        body: `Your student verification was not approved.\n\nReason: ${reason}\n\nYou can correct the details and submit again.`,
      };
    });
    return this.getForStaff(requestId);
  }

  private async submit(
    userId: string,
    dto: CreateVerificationRequestDto,
    document: UploadedContent | undefined,
    assertAllowed: (manager: EntityManager, user: User) => Promise<void>,
  ): Promise<VerificationView> {
    if (dto.graduationDate <= todayInDhaka()) {
      throw new BadRequestException('The graduation date must be in the future.');
    }
    const university = await this.universitiesService.findById(dto.universityId);
    if (!university) throw new NotFoundException('University not found.');

    const check = await this.universityVerification.verifyStudentId({
      studentIdNumber: dto.studentIdNumber,
      universityName: university.name,
    });
    if (!check.acceptedFormat) throw new BadRequestException(check.reason);

    const content = await this.filesService.storeDocument(document);
    try {
      const saved = await this.dataSource.transaction(async (manager) => {
        const user = await this.usersService.findByIdForUpdate(manager, userId);
        if (!user) throw new NotFoundException('Student account not found.');
        await assertAllowed(manager, user);

        const repository = manager.getRepository(VerificationRequest);
        const previous = await this.findLatest(repository, userId);
        if (previous?.status === VerificationStatus.PENDING) {
          throw new ConflictException('A verification request is already pending.');
        }

        const file = await this.filesService.record(manager, userId, content);
        const emailDomain = user.email.split('@')[1]?.toLowerCase() ?? '';
        const request = await repository.save(
          repository.create({
            userId,
            universityId: university.id,
            studentIdNumber: dto.studentIdNumber,
            graduationDate: dto.graduationDate,
            documentFileId: file.id,
            domainMatch: university.domains.some((domain) => domain.toLowerCase() === emailDomain),
            status: VerificationStatus.PENDING,
            rejectionReason: null,
            reviewedById: null,
            reviewedAt: null,
            attemptNumber: (previous?.attemptNumber ?? 0) + 1,
            submittedAt: new Date(),
          }),
        );
        if (user.status !== UserStatus.PENDING_VERIFICATION) {
          user.status = UserStatus.PENDING_VERIFICATION;
          await this.usersService.save(user, manager);
        }
        return request;
      });
      return toVerificationView({ ...saved, university });
    } catch (error) {
      await this.filesService.discard(content);
      if (isDuplicateError(error)) {
        throw new ConflictException(
          'This student ID is already in use for this university. Check the number or contact support.',
        );
      }
      throw error;
    }
  }

  /** Applies a decision, the account change and the audit record together, then notifies. */
  private async decide(
    requestId: string,
    reviewer: Reviewer,
    apply: (
      manager: EntityManager,
      request: VerificationRequest,
      user: User,
    ) => Promise<{ action: string; subject: string; template: string; body: string }>,
  ): Promise<void> {
    const { user, notice } = await this.dataSource.transaction(async (manager) => {
      const repository = manager.getRepository(VerificationRequest);
      const locked = await repository.findOne({
        where: { id: requestId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!locked) throw new NotFoundException('Verification request not found.');
      if (locked.status !== VerificationStatus.PENDING) {
        throw new ConflictException(`This request was already decided (${locked.status}).`);
      }
      const account = await this.usersService.findByIdForUpdate(manager, locked.userId);
      if (!account) throw new NotFoundException('Student account not found.');
      if (account.status !== UserStatus.PENDING_VERIFICATION) {
        throw new ConflictException(
          `The account is ${account.status}, so this request cannot be decided.`,
        );
      }

      const result = await apply(manager, locked, account);
      locked.reviewedById = reviewer.id;
      locked.reviewedAt = new Date();
      await repository.save(locked);
      await this.usersService.save(account, manager);
      await this.audit(manager, reviewer, locked.id, {
        action: result.action,
        beforeValues: { status: VerificationStatus.PENDING },
        afterValues: {
          status: locked.status,
          userId: locked.userId,
          ...(locked.rejectionReason ? { reason: locked.rejectionReason } : {}),
        },
      });
      const isApproved = !locked.rejectionReason;
      await this.domainEvents.publish(
        manager,
        isApproved ? 'verification.approved' : 'verification.rejected',
        [locked.userId],
        isApproved ? {} : { reason: locked.rejectionReason },
      );
      return { user: account, notice: result };
    });

    this.domainEvents.signal('matching.changed', undefined);
    try {
      await this.mailService.send({
        userId: user.id,
        recipientEmail: user.email,
        subject: notice.subject,
        template: notice.template,
        body: notice.body,
      });
    } catch (error) {
      this.logger.error('Could not send the verification outcome.', (error as Error).stack);
    }
  }

  private async audit(
    manager: EntityManager,
    reviewer: Reviewer,
    requestId: string,
    entry: Pick<AuditLog, 'action' | 'beforeValues' | 'afterValues'>,
  ): Promise<void> {
    const repository = manager.getRepository(AuditLog);
    await repository.save(
      repository.create({
        ...entry,
        actorId: reviewer.id,
        entityType: 'verification_request',
        entityId: requestId,
        ipAddress: reviewer.ipAddress,
      }),
    );
  }

  private async findLatest(
    repository: Repository<VerificationRequest>,
    userId: string,
  ): Promise<VerificationRequest | null> {
    return repository.findOne({
      where: { userId },
      relations: { university: true },
      order: { attemptNumber: 'DESC' },
    });
  }

  private async getRequest(requestId: string): Promise<VerificationRequest> {
    const request = await this.verificationRepository.findOne({
      where: { id: requestId },
      relations: { user: true, university: true, documentFile: true },
    });
    if (!request) throw new NotFoundException('Verification request not found.');
    return request;
  }
}
