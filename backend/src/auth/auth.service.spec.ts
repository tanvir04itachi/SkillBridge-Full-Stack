import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { DataSource, Repository } from 'typeorm';

import { AuthService } from '@/auth/auth.service';
import { Role } from '@/common/enums/role.enum';
import { UserStatus } from '@/common/enums/user-status.enum';
import { RefreshToken } from '@/database/entities/refresh-token.entity';
import { User } from '@/database/entities/user.entity';
import { DomainEvents } from '@/platform/domain-events.service';
import { TwoFactorService } from '@/auth/two-factor.service';
import { MailService } from '@/mail/mail.service';
import { UsersService } from '@/users/users.service';

/** Rules that need no database. Token rotation, locking and registration run in test/e2e. */
describe('AuthService', () => {
  const password = 'DemoPass!123';
  let passwordHash: string;

  beforeAll(async () => {
    passwordHash = await bcrypt.hash(password, 4);
  });

  const makeUser = (overrides: Partial<User> = {}): User =>
    ({
      id: 'STU-01',
      email: 'student@example.test',
      passwordHash,
      role: Role.STUDENT,
      status: UserStatus.ACTIVE,
      lockedUntil: null,
      ...overrides,
    }) as User;

  const setup = (user: User | null) => {
    const users = {
      normalizeEmail: (email: string) => email.trim().toLowerCase(),
      findByEmail: jest.fn().mockResolvedValue(user),
      findByEmailWithPassword: jest.fn().mockResolvedValue(user),
      recordFailedLogin: jest.fn().mockResolvedValue(false),
      save: jest.fn(async (saved: User) => saved),
    };
    const mail = {
      send: jest.fn().mockResolvedValue(undefined),
      countSince: jest.fn().mockResolvedValue(0),
    };
    const service = new AuthService(
      users as unknown as UsersService,
      new JwtService({ secret: 'test' }),
      new ConfigService(),
      mail as unknown as MailService,
      {} as Repository<RefreshToken>,
      {} as DataSource,
      {} as TwoFactorService,
      {} as DomainEvents,
    );
    return { service, users, mail };
  };

  const loginError = async (user: User | null, attempt: string): Promise<string> => {
    const { service } = setup(user);
    return service.login({ email: 'student@example.test', password: attempt }).then(
      () => 'no error',
      (error: Error) => error.message,
    );
  };

  it('rejects duplicate registration without exposing account details', async () => {
    const { service } = setup(makeUser());
    await expect(
      service.register({
        role: Role.STUDENT,
        email: 'student@example.test',
        password,
        fullName: 'Another Student',
        acceptedPolicies: true,
      }),
    ).rejects.toThrow('Unable to create an account with these details.');
  });

  it('gives the same message for every kind of login failure', async () => {
    const messages = [
      await loginError(null, password),
      await loginError(makeUser(), 'WrongPass!123'),
      await loginError(makeUser({ status: UserStatus.PENDING_EMAIL }), password),
      await loginError(makeUser({ status: UserStatus.SUSPENDED }), password),
      await loginError(makeUser({ lockedUntil: new Date(Date.now() + 60_000) }), password),
    ];
    expect(new Set(messages).size).toBe(1);
    expect(messages[0]).toContain('Invalid email or password.');
  });

  it('notifies the owner when a failed login locks the account', async () => {
    const { service, users, mail } = setup(makeUser());
    users.recordFailedLogin.mockResolvedValue(true);
    await expect(
      service.login({ email: 'student@example.test', password: 'WrongPass!123' }),
    ).rejects.toThrow();
    expect(mail.send).toHaveBeenCalledWith(expect.objectContaining({ template: 'account-locked' }));
  });

  it('answers password-reset requests identically for any address', async () => {
    const known = setup(makeUser());
    const unknown = setup(null);
    const request = { email: 'student@example.test' };
    expect(await known.service.forgotPassword(request)).toEqual(
      await unknown.service.forgotPassword(request),
    );
    expect(known.mail.send).toHaveBeenCalledTimes(1);
    expect(unknown.mail.send).not.toHaveBeenCalled();
  });

  it('keeps the same answer when mail delivery fails', async () => {
    const { service, mail } = setup(makeUser());
    jest.spyOn(service['logger'], 'error').mockImplementation();
    mail.send.mockRejectedValue(new Error('SMTP is down'));
    await expect(service.forgotPassword({ email: 'student@example.test' })).resolves.toEqual({
      message: expect.stringContaining('If the account exists'),
    });
  });

  it('stops sending reset and confirmation messages after three in an hour', async () => {
    const { service, mail, users } = setup(makeUser());
    mail.countSince.mockResolvedValue(3);
    await service.forgotPassword({ email: 'student@example.test' });
    users.findByEmail.mockResolvedValue(makeUser({ status: UserStatus.PENDING_EMAIL }));
    await service.resendConfirmation('student@example.test');
    expect(mail.send).not.toHaveBeenCalled();
  });
});
