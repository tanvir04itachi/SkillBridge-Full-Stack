import 'dotenv/config';
import { INestApplication } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from 'pg';
import request from 'supertest';
import { DataSource } from 'typeorm';

import { ScheduledTasksService } from '@/admin/scheduled-tasks.service';
import { createTotpSecret, totpCode } from '@/auth/totp';
import { Role } from '@/common/enums/role.enum';
import { UserStatus } from '@/common/enums/user-status.enum';
import { StudentProfile } from '@/database/entities/student-profile.entity';
import { ClientProfile } from '@/database/entities/client-profile.entity';
import { University } from '@/database/entities/university.entity';
import { User } from '@/database/entities/user.entity';
import { CryptoService } from '@/platform/crypto.service';
import { QueueService } from '@/platform/queue.service';

/** One database for each Jest worker, so the suites can run side by side. */
const TEST_DATABASE = `skillbridge_${Number(process.env.JEST_WORKER_ID ?? 1)}_e2e`;
export const PASSWORD = 'DemoPass!123';
export const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from('fake demo image'),
]);

export interface TestApp {
  app: INestApplication;
  db: DataSource;
  uploads: string;
  api: () => ReturnType<typeof request>;
  addUser: (role: Role, status: UserStatus, email: string) => Promise<User>;
  tokenFor: (email: string) => Promise<string>;
  lastMail: (email: string, template: string) => Promise<string>;
  /** Delivers queued notifications and e-mails now. */
  drain: () => Promise<void>;
  /** Runs every scheduled task now. */
  tick: () => Promise<void>;
  close: () => Promise<void>;
}

/** Recreates a database used only by these tests. The development database is never touched. */
async function recreateDatabase(): Promise<void> {
  const client = new Client({
    host: process.env.DATABASE_HOST ?? 'localhost',
    port: Number(process.env.DATABASE_PORT ?? 5432),
    user: process.env.DATABASE_USER ?? 'postgres',
    password: process.env.DATABASE_PASSWORD ?? '1234',
    database: 'postgres',
  });
  await client.connect();
  try {
    await client.query(`DROP DATABASE IF EXISTS ${TEST_DATABASE}`);
    await client.query(`CREATE DATABASE ${TEST_DATABASE}`);
  } finally {
    await client.end();
  }
}

export async function startTestApp(authRateLimit = 100000): Promise<TestApp> {
  const uploads = await mkdtemp(join(tmpdir(), 'skillbridge-e2e-'));
  Object.assign(process.env, {
    NODE_ENV: 'test',
    DATABASE_NAME: TEST_DATABASE,
    MAIL_MODE: 'mock',
    BACKGROUND_JOBS: 'false',
    UPLOAD_DIR: uploads,
    AUTH_RATE_LIMIT: String(authRateLimit),
  });
  await recreateDatabase();

  // Imported here because configuration and data source read the environment when loaded.
  const migrations = (await import('@/database/data-source')).default;
  await migrations.initialize();
  try {
    await migrations.runMigrations();
  } finally {
    await migrations.destroy();
  }

  const { AppModule } = await import('@/app.module');
  const { configureApp } = await import('@/app.setup');
  const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = module.createNestApplication<NestExpressApplication>({ rawBody: true });
  configureApp(app);
  // One listening server for all requests, so parallel tests share it.
  await app.listen(0);
  const db = app.get(DataSource);
  const passwordHash = await bcrypt.hash(PASSWORD, 4);
  await db
    .getRepository(University)
    .save([{ name: 'Demo University', domains: ['uni.demo'] }, { name: 'Other University' }]);

  const staffSecrets = new Map<string, string>();
  const api = () => request(app.getHttpServer());
  return {
    app,
    db,
    uploads,
    api,
    addUser: async (role, status, email) => {
      const isStaff = role === Role.ADMIN || role === Role.MODERATOR;
      const user = await db.getRepository(User).save(
        db.getRepository(User).create({
          email,
          passwordHash,
          fullName: 'Test User',
          role,
          status,
          organizationName: role === Role.CLIENT ? 'Test Organisation' : null,
          emailConfirmedAt: new Date(),
        }),
      );
      if (role === Role.STUDENT) {
        const isVerified = status === UserStatus.ACTIVE;
        await db.getRepository(StudentProfile).insert({
          userId: user.id,
          graduationDate: isVerified ? '2099-12-31' : null,
        });
        if (isVerified) await db.getRepository(User).update(user.id, { verifiedAt: new Date() });
      }
      if (role === Role.CLIENT) {
        await db
          .getRepository(ClientProfile)
          .insert({ userId: user.id, organizationName: 'Test Organisation' });
      }
      if (isStaff) {
        const secret = createTotpSecret();
        staffSecrets.set(email, secret);
        await db.getRepository(User).update(user.id, {
          totpSecret: app.get(CryptoService).encrypt(secret, `totp:${user.id}`),
          totpEnabledAt: new Date(),
        });
      }
      return user;
    },
    tokenFor: async (email) => {
      const secret = staffSecrets.get(email);
      // A code works once, so a test that signs in twice within 30 seconds needs this reset.
      if (secret) await db.query('UPDATE users SET totp_last_step = 0 WHERE email = $1', [email]);
      const response = await api()
        .post('/api/v1/auth/login')
        .send({ email, password: PASSWORD, ...(secret && { twoFactorCode: totpCode(secret) }) });
      return response.body.data.accessToken as string;
    },
    drain: async () => {
      while ((await app.get(QueueService).drain()) > 0);
    },
    tick: () => app.get(ScheduledTasksService).runAll(),
    lastMail: async (email, template) => {
      const [mail] = await db.query(
        'SELECT body FROM emails WHERE recipient_email = $1 AND template = $2 ORDER BY sent_at DESC LIMIT 1',
        [email, template],
      );
      return (mail?.body as string | undefined) ?? '';
    },
    close: async () => {
      await app.close();
      await rm(uploads, { recursive: true, force: true });
    },
  };
}

export function tokenIn(body: string): string {
  return /Token: ([0-9a-f]{64})/.exec(body)?.[1] ?? '';
}
