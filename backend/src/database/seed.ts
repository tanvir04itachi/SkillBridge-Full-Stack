import 'reflect-metadata';
import 'dotenv/config';
import * as bcrypt from 'bcrypt';

import dataSource from '@/database/data-source';
import { ClientProfile } from '@/database/entities/client-profile.entity';
import { StudentProfile } from '@/database/entities/student-profile.entity';
import { University } from '@/database/entities/university.entity';
import { User } from '@/database/entities/user.entity';
import { VerificationRequest } from '@/database/entities/verification-request.entity';
import { Role } from '@/common/enums/role.enum';
import { UserStatus } from '@/common/enums/user-status.enum';
import { VerificationStatus } from '@/common/enums/verification-status.enum';

async function seed(): Promise<void> {
  await dataSource.initialize();

  try {
    await dataSource.runMigrations();
    if (process.argv.includes('--reset')) {
      await resetDemoData();
    }

    const userRepository = dataSource.getRepository(User);
    const universityRepository = dataSource.getRepository(University);
    const studentProfileRepository = dataSource.getRepository(StudentProfile);
    const clientProfileRepository = dataSource.getRepository(ClientProfile);
    const verificationRepository = dataSource.getRepository(VerificationRequest);

    const universities = [
      await seedUniversity(
        universityRepository,
        'American International University-Bangladesh (Demo)',
        ['aiub.demo'],
      ),
      await seedUniversity(universityRepository, 'SkillBridge Institute of Technology (Demo)', [
        'sbit.demo',
      ]),
    ];

    const admin = await seedUser(userRepository, {
      email: 'admin@skillbridge.demo',
      fullName: 'SkillBridge Demo Admin',
      role: Role.ADMIN,
      status: UserStatus.ACTIVE,
    });
    await seedUser(userRepository, {
      email: 'moderator@skillbridge.demo',
      fullName: 'SkillBridge Demo Moderator',
      role: Role.MODERATOR,
      status: UserStatus.ACTIVE,
    });

    const students = [
      await seedUser(userRepository, {
        email: 'student.one@aiub.demo',
        fullName: 'Ayesha Rahman',
        role: Role.STUDENT,
        status: UserStatus.ACTIVE,
      }),
      await seedUser(userRepository, {
        email: 'student.two@sbit.demo',
        fullName: 'Nafis Ahmed',
        role: Role.STUDENT,
        status: UserStatus.ACTIVE,
      }),
      await seedUser(userRepository, {
        email: 'student.three@example.test',
        fullName: 'Tasnim Islam',
        role: Role.STUDENT,
        status: UserStatus.ACTIVE,
      }),
    ];

    const studentProfiles = [
      {
        universityId: universities[0].id,
        programme: 'Computer Science and Engineering',
        batch: '2022',
        biography: 'Frontend developer focused on accessible React applications.',
        ratingAverage: 4.8,
        ratingCount: 8,
        completedContractCount: 8,
      },
      {
        universityId: universities[1].id,
        programme: 'Software Engineering',
        batch: '2023',
        biography: 'Backend developer experienced with NestJS and PostgreSQL.',
        ratingAverage: 4.6,
        ratingCount: 5,
        completedContractCount: 5,
      },
      {
        universityId: universities[0].id,
        programme: 'Computer Science and Engineering',
        batch: '2021',
        biography: 'UI/UX designer and developer building practical product prototypes.',
        ratingAverage: 4.9,
        ratingCount: 11,
        completedContractCount: 11,
      },
    ];

    for (const [index, student] of students.entries()) {
      const existing = await studentProfileRepository.findOne({ where: { userId: student.id } });
      if (!existing) {
        const profile = studentProfiles[index];
        await studentProfileRepository.save(
          studentProfileRepository.create({
            userId: student.id,
            ...profile,
            availabilityStatus: 'AVAILABLE',
          }),
        );
      }
    }

    const clients = [
      await seedUser(userRepository, {
        email: 'client.one@skillbridge.demo',
        fullName: 'Farhan Chowdhury',
        role: Role.CLIENT,
        status: UserStatus.ACTIVE,
        organizationName: 'Dhaka Digital Studio (Demo)',
      }),
      await seedUser(userRepository, {
        email: 'client.two@skillbridge.demo',
        fullName: 'Sadia Karim',
        role: Role.CLIENT,
        status: UserStatus.ACTIVE,
        organizationName: 'Learning Access Foundation (Demo)',
      }),
    ];

    const clientOrganizationTypes = ['Startup', 'Non-profit'];

    for (const [index, client] of clients.entries()) {
      const existing = await clientProfileRepository.findOne({ where: { userId: client.id } });
      if (!existing) {
        await clientProfileRepository.save(
          clientProfileRepository.create({
            userId: client.id,
            organizationName: client.organizationName ?? 'Demo Organization',
            organizationType: clientOrganizationTypes[index],
            contactPerson: client.fullName,
          }),
        );
      }
    }

    const pendingStudent = await seedUser(userRepository, {
      email: 'pending.student@example.test',
      fullName: 'Pending Demo Student',
      role: Role.STUDENT,
      status: UserStatus.PENDING_VERIFICATION,
    });
    const rejectedStudent = await seedUser(userRepository, {
      email: 'rejected.student@example.test',
      fullName: 'Rejected Demo Student',
      role: Role.STUDENT,
      status: UserStatus.REJECTED,
    });

    await ensureStudentProfile(studentProfileRepository, pendingStudent, {
      universityId: universities[0].id,
      programme: 'Information Systems',
      batch: '2024',
    });
    await ensureStudentProfile(studentProfileRepository, rejectedStudent, {
      universityId: universities[1].id,
      programme: 'Computer Science',
      batch: '2024',
    });

    await ensureVerification(verificationRepository, pendingStudent, universities[0], {
      status: VerificationStatus.PENDING,
      studentIdNumber: 'DEMO-PENDING-0001',
    });
    await ensureVerification(verificationRepository, students[0], universities[0], {
      status: VerificationStatus.APPROVED,
      studentIdNumber: 'DEMO-APPROVED-0001',
      reviewedById: admin.id,
    });
    await ensureVerification(verificationRepository, rejectedStudent, universities[1], {
      status: VerificationStatus.REJECTED,
      studentIdNumber: 'INVALID-0001',
      rejectionReason: 'Demo ID format did not match the participating university format.',
      reviewedById: admin.id,
    });

    console.log(
      `SkillBridge demo seed completed: ${universities.length} universities, ` +
        `${students.length + 2} students, ${clients.length} clients, 1 moderator and 1 administrator.`,
    );
  } finally {
    await dataSource.destroy();
  }
}

async function resetDemoData(): Promise<void> {
  await dataSource.transaction(async (manager) => {
    await manager.query(`
      TRUNCATE TABLE
        "audit_logs",
        "emails",
        "verification_requests",
        "client_profiles",
        "student_profiles",
        "refresh_tokens",
        "universities",
        "users"
      RESTART IDENTITY CASCADE
    `);

    await manager.query(`
      ALTER SEQUENCE "skillbridge_user_student_seq" RESTART WITH 1;
      ALTER SEQUENCE "skillbridge_user_client_seq" RESTART WITH 1;
      ALTER SEQUENCE "skillbridge_user_moderator_seq" RESTART WITH 1;
      ALTER SEQUENCE "skillbridge_user_admin_seq" RESTART WITH 1;
      ALTER SEQUENCE "skillbridge_university_seq" RESTART WITH 1;
      ALTER SEQUENCE "skillbridge_session_seq" RESTART WITH 1;
      ALTER SEQUENCE "skillbridge_session_family_seq" RESTART WITH 1;
      ALTER SEQUENCE "skillbridge_verification_seq" RESTART WITH 1;
      ALTER SEQUENCE "skillbridge_email_seq" RESTART WITH 1;
      ALTER SEQUENCE "skillbridge_audit_log_seq" RESTART WITH 1
    `);
  });

  console.log('Existing SkillBridge application data deleted and ID sequences reset.');
}

async function seedUniversity(
  repository: ReturnType<typeof dataSource.getRepository<University>>,
  name: string,
  domains: string[],
): Promise<University> {
  let university = await repository.findOne({ where: { name } });
  if (!university) {
    university = await repository.save(repository.create({ name, domains, isActive: true }));
  }
  return university;
}

async function seedUser(
  repository: ReturnType<typeof dataSource.getRepository<User>>,
  input: {
    email: string;
    fullName: string;
    role: Role;
    status: UserStatus;
    organizationName?: string;
  },
): Promise<User> {
  let user = await repository.findOne({ where: { email: input.email.toLowerCase() } });
  if (!user) {
    user = await repository.save(
      repository.create({
        email: input.email.toLowerCase(),
        passwordHash: await bcrypt.hash('DemoPass!123', 12),
        fullName: input.fullName,
        role: input.role,
        status: input.status,
        organizationName: input.organizationName ?? null,
        emailConfirmedAt: new Date(),
        verifiedAt:
          input.role === Role.STUDENT && input.status === UserStatus.ACTIVE ? new Date() : null,
        failedLoginCount: 0,
        lockedUntil: null,
        emailConfirmationTokenHash: null,
        emailConfirmationExpiresAt: null,
        passwordResetTokenHash: null,
        passwordResetExpiresAt: null,
        lastLoginAt: null,
      }),
    );
  }
  return user;
}

async function ensureStudentProfile(
  repository: ReturnType<typeof dataSource.getRepository<StudentProfile>>,
  user: User,
  input: { universityId: string; programme: string; batch: string },
): Promise<void> {
  const existing = await repository.findOne({ where: { userId: user.id } });
  if (existing) return;

  await repository.save(
    repository.create({
      userId: user.id,
      universityId: input.universityId,
      programme: input.programme,
      batch: input.batch,
      availabilityStatus: 'UNAVAILABLE',
      ratingAverage: 0,
      ratingCount: 0,
      completedContractCount: 0,
    }),
  );
}

async function ensureVerification(
  repository: ReturnType<typeof dataSource.getRepository<VerificationRequest>>,
  user: User,
  university: University,
  input: {
    status: VerificationStatus;
    studentIdNumber: string;
    rejectionReason?: string;
    reviewedById?: string;
  },
): Promise<void> {
  const existing = await repository.findOne({ where: { userId: user.id } });
  if (existing) return;
  await repository.save(
    repository.create({
      userId: user.id,
      universityId: university.id,
      studentIdNumber: input.studentIdNumber,
      documentReference: 'demo-document-reference',
      domainMatch: true,
      status: input.status,
      rejectionReason: input.rejectionReason ?? null,
      reviewedById: input.reviewedById ?? null,
      attemptNumber: 1,
      submittedAt: new Date(),
      reviewedAt: input.status === VerificationStatus.PENDING ? null : new Date(),
    }),
  );
}

void seed().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
