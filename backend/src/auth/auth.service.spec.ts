import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { Repository } from 'typeorm';

import { Role } from '@/common/enums/role.enum';
import { UserStatus } from '@/common/enums/user-status.enum';
import { ClientProfile } from '@/database/entities/client-profile.entity';
import { RefreshToken } from '@/database/entities/refresh-token.entity';
import { StudentProfile } from '@/database/entities/student-profile.entity';
import { User } from '@/database/entities/user.entity';
import { AuthService } from '@/auth/auth.service';
import { MailPort } from '@/mail/ports/mail.port';
import { PublicUser, UsersService } from '@/users/users.service';

describe('AuthService', () => {
  const password = 'DemoPass!123';
  const makeUser = (overrides: Partial<User> = {}): User => ({
    id: 'user-1',
    email: 'student@example.test',
    passwordHash: '',
    fullName: 'Demo Student',
    role: Role.STUDENT,
    status: UserStatus.PENDING_EMAIL,
    organizationName: null,
    emailConfirmedAt: null,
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
    ...overrides,
  });

  const publicUser = (user: User): PublicUser => ({
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    role: user.role,
    status: user.status,
    organizationName: user.organizationName,
    emailConfirmedAt: user.emailConfirmedAt,
    verifiedAt: user.verifiedAt,
    createdAt: user.createdAt,
  });

  const setup = async () => {
    const users = {
      normalizeEmail: jest.fn((email: string) => email.trim().toLowerCase()),
      findByEmail: jest.fn(),
      findByEmailWithPassword: jest.fn(),
      findByEmailConfirmationHash: jest.fn(),
      findByPasswordResetHash: jest.fn(),
      create: jest.fn(),
      save: jest.fn(async (user: User) => user),
      toPublicUser: jest.fn(async (user: User) => publicUser(user)),
    } as unknown as UsersService;

    const sessions: RefreshToken[] = [];
    let sessionSequence = 0;
    let familySequence = 0;
    const refreshRepository = {
      create: jest.fn((input: Partial<RefreshToken>) => input as RefreshToken),
      save: jest.fn(async (session: RefreshToken) => {
        const existingIndex = sessions.findIndex((item) => item.id === session.id);
        if (existingIndex === -1) sessions.push(session);
        else sessions[existingIndex] = session;
        return session;
      }),
      findOne: jest.fn(async (options: { where: { id: string } }) => {
        const session = sessions.find((item) => item.id === options.where.id);
        return session ? { ...session, user: makeUser({ id: session.userId }) } : null;
      }),
      find: jest.fn(async () => sessions),
      update: jest.fn(
        async (
          where: { id?: string; userId?: string; familyId?: string },
          values: Partial<RefreshToken>,
        ) => {
          for (const session of sessions) {
            const matches =
              (!where.id || session.id === where.id) &&
              (!where.userId || session.userId === where.userId) &&
              (!where.familyId || session.familyId === where.familyId);
            if (matches) Object.assign(session, values);
          }
          return { affected: sessions.length };
        },
      ),
      query: jest.fn(async (_sql: string, values: [string | null]) => [
        {
          sessionId: `SES-${String(++sessionSequence).padStart(2, '0')}`,
          familyId: values[0] ?? `FAM-${String(++familySequence).padStart(2, '0')}`,
        },
      ]),
    } as unknown as Repository<RefreshToken>;

    const mail: MailPort = { send: jest.fn(async () => undefined) };
    const studentRepository = {
      create: jest.fn((input: Partial<StudentProfile>) => input as StudentProfile),
      save: jest.fn(async (profile: StudentProfile) => profile),
    } as unknown as Repository<StudentProfile>;
    const clientRepository = {
      create: jest.fn((input: Partial<ClientProfile>) => input as ClientProfile),
      save: jest.fn(async (profile: ClientProfile) => profile),
    } as unknown as Repository<ClientProfile>;
    const userRepository = {} as Repository<User>;
    const jwtService = new JwtService({ secret: 'skillbridge-local-access-secret' });
    const config = {
      get: jest.fn((key: string) => {
        if (key === 'jwt.refreshSecret') return 'skillbridge-local-refresh-secret';
        return undefined;
      }),
    };
    const service = new AuthService(
      users,
      jwtService,
      config as never,
      mail,
      refreshRepository,
      studentRepository,
      clientRepository,
      userRepository,
    );

    return { service, users, sessions, mail };
  };

  it('registers a student with a bcrypt password hash and mock email', async () => {
    const { service, users, mail } = await setup();
    const user = makeUser({ status: UserStatus.PENDING_EMAIL });
    (users.create as jest.Mock).mockImplementation(async (input: Partial<User>) => ({
      ...user,
      ...input,
    }));

    const result = await service.register({
      role: Role.STUDENT,
      email: ' Student@Example.Test ',
      password,
      fullName: 'Demo Student',
    });

    expect(result.message).toContain('Registration successful');
    expect(
      await bcrypt.compare(password, (users.create as jest.Mock).mock.calls[0][0].passwordHash),
    ).toBe(true);
    expect(mail.send).toHaveBeenCalledTimes(1);
  });

  it('rejects duplicate email registration without exposing account details', async () => {
    const { service, users } = await setup();
    (users.findByEmail as jest.Mock).mockResolvedValue(makeUser());

    await expect(
      service.register({
        role: Role.STUDENT,
        email: 'student@example.test',
        password,
        fullName: 'Another Student',
      }),
    ).rejects.toThrow('Unable to create an account with these details.');
  });

  it('logs in valid users and rotates refresh tokens', async () => {
    const { service, users, sessions } = await setup();
    const user = makeUser({
      status: UserStatus.ACTIVE,
      passwordHash: await bcrypt.hash(password, 4),
    });
    (users.findByEmailWithPassword as jest.Mock).mockResolvedValue(user);
    (users.save as jest.Mock).mockImplementation(async (saved: User) => saved);

    const first = await service.login({ email: user.email, password });
    expect(first.accessToken).toBeDefined();
    expect(sessions).toHaveLength(1);

    const second = await service.refresh(first.refreshToken);
    expect(second.accessToken).toBeDefined();
    expect(sessions).toHaveLength(2);
    expect(sessions[0].revokedAt).toBeInstanceOf(Date);
    expect(sessions[0].replacedByTokenId).toBe(second.sessionId);
  });

  it('rejects invalid passwords and suspended users', async () => {
    const { service, users } = await setup();
    const user = makeUser({
      status: UserStatus.ACTIVE,
      passwordHash: await bcrypt.hash(password, 4),
    });
    (users.findByEmailWithPassword as jest.Mock).mockResolvedValue(user);
    await expect(service.login({ email: user.email, password: 'WrongPass!123' })).rejects.toThrow(
      'Invalid email or password.',
    );

    (users.findByEmailWithPassword as jest.Mock).mockResolvedValue(
      makeUser({ status: UserStatus.SUSPENDED, passwordHash: await bcrypt.hash(password, 4) }),
    );
    await expect(service.login({ email: user.email, password })).rejects.toThrow(
      'Invalid email or password.',
    );
  });

  it('logs out a refresh session and creates generic password reset messages', async () => {
    const { service, users, sessions, mail } = await setup();
    const user = makeUser({
      status: UserStatus.ACTIVE,
      passwordHash: await bcrypt.hash(password, 4),
    });
    (users.findByEmailWithPassword as jest.Mock).mockResolvedValue(user);
    (users.findByEmail as jest.Mock).mockResolvedValue(user);
    (users.save as jest.Mock).mockImplementation(async (saved: User) => saved);

    const login = await service.login({ email: user.email, password });
    await service.logout(login.refreshToken);
    expect(sessions[0].revokedAt).toBeInstanceOf(Date);

    const response = await service.forgotPassword({ email: user.email });
    expect(response.message).toContain('If the account exists');
    expect(mail.send).toHaveBeenCalledTimes(1);
  });
});
