import 'reflect-metadata';
import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import * as bcrypt from 'bcrypt';
import { In, IsNull } from 'typeorm';

import dataSource from '@/database/data-source';
import { ClientProfile } from '@/database/entities/client-profile.entity';
import { StudentProfile } from '@/database/entities/student-profile.entity';
import { University } from '@/database/entities/university.entity';
import { User } from '@/database/entities/user.entity';
import { VerificationRequest } from '@/database/entities/verification-request.entity';
import { Role } from '@/common/enums/role.enum';
import { UserStatus } from '@/common/enums/user-status.enum';
import { VerificationStatus } from '@/common/enums/verification-status.enum';
import { DEMO_PASSWORD, DEMO_STAFF } from '@/database/seeds/demo-accounts';
import { DemoPeople, seedCatalogue, seedMarketplace } from '@/database/seeds/marketplace';
import { resetDemoData } from '@/database/seeds/reset';
import { CryptoService } from '@/platform/crypto.service';

/** Keeps demo students verified for about two years from the day the seed runs. */
const GRADUATION_DATE = `${new Date().getFullYear() + 2}-12-31`;

async function seedAccounts(): Promise<DemoPeople> {
  await dataSource.initialize();

  try {
    await dataSource.runMigrations();
    if (process.argv.includes('--reset')) {
      await resetDemoData(dataSource);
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
      email: DEMO_STAFF.admin.email,
      fullName: 'SkillBridge Demo Admin',
      role: Role.ADMIN,
      status: UserStatus.ACTIVE,
    });
    const moderator = await seedUser(userRepository, {
      email: DEMO_STAFF.moderator.email,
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
      },
      {
        universityId: universities[1].id,
        programme: 'Software Engineering',
        batch: '2023',
        biography: 'Backend developer experienced with NestJS and PostgreSQL.',
      },
      {
        universityId: universities[0].id,
        programme: 'Computer Science and Engineering',
        batch: '2021',
        biography: 'UI/UX designer and developer building practical product prototypes.',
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
            graduationDate: GRADUATION_DATE,
            availabilityStatus: 'AVAILABLE',
          }),
        );
      }
    }

    await studentProfileRepository.update(
      { userId: In(students.map((student) => student.id)), graduationDate: IsNull() },
      { graduationDate: GRADUATION_DATE },
    );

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
    for (const [index, student] of students.entries()) {
      const university = universities.find(
        (item) => item.id === studentProfiles[index].universityId,
      )!;
      await ensureVerification(verificationRepository, student, university, {
        status: VerificationStatus.APPROVED,
        studentIdNumber: `DEMO-APPROVED-000${index + 1}`,
        reviewedById: admin.id,
      });
    }
    await ensureVerification(verificationRepository, rejectedStudent, universities[1], {
      status: VerificationStatus.REJECTED,
      studentIdNumber: 'INVALID-0001',
      rejectionReason: 'Demo ID format did not match the participating university format.',
      reviewedById: admin.id,
    });

    await seedCatalogue(dataSource);
    return { admin, moderator, students, clients };
  } finally {
    await dataSource.destroy();
  }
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
        passwordHash: await bcrypt.hash(DEMO_PASSWORD, 12),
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
  if (existing) {
    await repository.update(
      { id: existing.id, graduationDate: IsNull() },
      { graduationDate: GRADUATION_DATE },
    );
    return;
  }
  await repository.save(
    repository.create({
      userId: user.id,
      universityId: university.id,
      studentIdNumber: input.studentIdNumber,
      graduationDate: GRADUATION_DATE,
      documentFileId: null,
      domainMatch: university.domains.includes(user.email.split('@')[1]),
      status: input.status,
      rejectionReason: input.rejectionReason ?? null,
      reviewedById: input.reviewedById ?? null,
      attemptNumber: 1,
      submittedAt: new Date(),
      reviewedAt: input.status === VerificationStatus.PENDING ? null : new Date(),
    }),
  );
}

/** Staff must use two-factor login, so the demo staff get a known secret (npm run demo:code). */
async function enableStaffTwoFactor(
  cryptoService: CryptoService,
  staff: [User, string][],
): Promise<void> {
  for (const [user, secret] of staff) {
    await dataSource.getRepository(User).update(
      { id: user.id, totpEnabledAt: IsNull() },
      {
        totpSecret: cryptoService.encrypt(secret, `totp:${user.id}`),
        totpEnabledAt: new Date(),
      },
    );
  }
}

/** Replaces the made-up ratings of older seeds with the real result of each profile. */
async function recalculateProfiles(): Promise<void> {
  for (const [table, column] of [
    ['student_profiles', 'student_id'],
    ['client_profiles', 'client_id'],
  ]) {
    await dataSource.query(`
      UPDATE ${table} p SET
        rating_average = COALESCE((SELECT round(avg(rating), 2) FROM reviews
          WHERE reviewee_id = p.user_id AND published_at IS NOT NULL AND hidden_at IS NULL), 0),
        rating_count = (SELECT count(*) FROM reviews
          WHERE reviewee_id = p.user_id AND published_at IS NOT NULL AND hidden_at IS NULL),
        completed_contract_count = (SELECT count(*) FROM contracts
          WHERE ${column} = p.user_id AND status = 'COMPLETED')`);
  }
}

async function seed(): Promise<void> {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('The demo seed must not run in production.');
  }
  const people = await seedAccounts();

  // The seed delivers the queue itself and sends every message to the simulated inbox only.
  Object.assign(process.env, { BACKGROUND_JOBS: 'false', MAIL_MODE: 'mock' });
  const { AppModule } = await import('@/app.module');
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
  await dataSource.initialize();
  try {
    await enableStaffTwoFactor(app.get(CryptoService), [
      [people.admin, DEMO_STAFF.admin.totpSecret],
      [people.moderator, DEMO_STAFF.moderator.totpSecret],
    ]);
    await recalculateProfiles();
    await seedMarketplace(app, people);
    const [totals] = await dataSource.query(`SELECT
      (SELECT count(*) FROM users) AS users, (SELECT count(*) FROM jobs) AS jobs,
      (SELECT count(*) FROM contracts) AS contracts, (SELECT count(*) FROM reviews) AS reviews`);
    console.log(
      `SkillBridge demo seed completed: ${totals.users} accounts, ${totals.jobs} jobs, ` +
        `${totals.contracts} contracts and ${totals.reviews} reviews.`,
    );
  } finally {
    await dataSource.destroy();
    await app.close();
  }
}

void seed().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
