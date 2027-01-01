import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcrypt';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { DataSource, EntityManager, IsNull, MoreThan, Repository } from 'typeorm';

import { ConfirmEmailDto } from '@/auth/dto/confirm-email.dto';
import { ForgotPasswordDto } from '@/auth/dto/forgot-password.dto';
import { LoginDto } from '@/auth/dto/login.dto';
import { RegisterDto } from '@/auth/dto/register.dto';
import { ResetPasswordDto } from '@/auth/dto/reset-password.dto';
import { CURRENT_POLICIES } from '@/auth/policies';
import { Role } from '@/common/enums/role.enum';
import { UserStatus } from '@/common/enums/user-status.enum';
import { isDuplicateError } from '@/common/utils/database-errors';
import { ClientProfile } from '@/database/entities/client-profile.entity';
import { PolicyAcceptance } from '@/database/entities/policy-acceptance.entity';
import { RefreshToken } from '@/database/entities/refresh-token.entity';
import { StudentProfile } from '@/database/entities/student-profile.entity';
import { User } from '@/database/entities/user.entity';
import { DomainEvents } from '@/platform/domain-events.service';
import { TwoFactorService } from '@/auth/two-factor.service';
import { MailService } from '@/mail/mail.service';
import { MailMessage } from '@/mail/ports/mail.port';
import { LOCK_MINUTES, PublicUser, UsersService } from '@/users/users.service';

export interface AccessTokenPayload {
  sub: string;
  email: string;
  role: Role;
  version: number;
  type: 'access';
}

interface RefreshTokenPayload {
  sub: string;
  sessionId: string;
  familyId: string;
  type: 'refresh';
}

interface TokenPair {
  accessToken: string;
  refreshToken: string;
  sessionId: string;
}

export interface SessionView {
  id: string;
  current: boolean;
  userAgent: string | null;
  ipAddress: string | null;
  createdAt: Date;
  lastUsedAt: Date | null;
  expiresAt: Date;
}

const EMAIL_TOKEN_HOURS = 24;
const PASSWORD_RESET_MINUTES = 15;
const REFRESH_TOKEN_DAYS = 7;
const BCRYPT_ROUNDS = 12;
const MAX_MAILS_PER_HOUR = 3;
const RESEND_TEMPLATE = 'account-confirmation-resend';
const RESET_TEMPLATE = 'password-reset';

/** One message for every login failure, so it never reveals whether an account exists (FR-04.5). */
const LOGIN_FAILED =
  'Invalid email or password. If they are correct, check that your email is confirmed, ' +
  `or try again in ${LOCK_MINUTES} minutes.`;
const DUPLICATE_ACCOUNT = 'Unable to create an account with these details.';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly unknownUserHash = bcrypt.hash(randomBytes(16).toString('hex'), BCRYPT_ROUNDS);

  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly mailService: MailService,
    @InjectRepository(RefreshToken)
    private readonly refreshTokenRepository: Repository<RefreshToken>,
    private readonly dataSource: DataSource,
    private readonly twoFactorService: TwoFactorService,
    private readonly domainEvents: DomainEvents,
  ) {}

  async register(dto: RegisterDto): Promise<{ message: string; user: PublicUser }> {
    const email = this.usersService.normalizeEmail(dto.email);
    if (await this.usersService.findByEmail(email, true)) {
      throw new ConflictException(DUPLICATE_ACCOUNT);
    }

    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);
    const confirmationToken = this.createToken();
    const organizationName = dto.role === Role.CLIENT ? (dto.organizationName ?? null) : null;

    let user: User;
    try {
      user = await this.dataSource.transaction(async (manager) => {
        const created = await this.usersService.create(
          {
            email,
            passwordHash,
            fullName: dto.fullName,
            role: dto.role,
            status: UserStatus.PENDING_EMAIL,
            organizationName,
            emailConfirmationTokenHash: this.hashToken(confirmationToken),
            emailConfirmationExpiresAt: this.addHours(new Date(), EMAIL_TOKEN_HOURS),
          },
          manager,
        );
        if (organizationName) {
          await manager.insert(ClientProfile, { userId: created.id, organizationName });
        } else {
          await manager.insert(StudentProfile, { userId: created.id });
        }
        const acceptedAt = new Date();
        await manager.insert(
          PolicyAcceptance,
          CURRENT_POLICIES.map((item) => ({ ...item, userId: created.id, acceptedAt })),
        );
        return created;
      });
    } catch (error) {
      if (isDuplicateError(error)) throw new ConflictException(DUPLICATE_ACCOUNT);
      throw error;
    }

    await this.sendMail(this.confirmationMail(user, confirmationToken, 'account-confirmation'));
    return {
      message: 'Registration successful. Open the confirmation message to activate your account.',
      user: this.usersService.toPublicUser(user),
    };
  }

  async confirmEmail(dto: ConfirmEmailDto): Promise<{ message: string; user: PublicUser }> {
    const user = await this.usersService.findByEmailConfirmationHash(this.hashToken(dto.token));
    if (
      !user ||
      user.status !== UserStatus.PENDING_EMAIL ||
      !user.emailConfirmationExpiresAt ||
      user.emailConfirmationExpiresAt < new Date()
    ) {
      throw new UnauthorizedException(
        'The confirmation link is invalid or expired. Request a new one.',
      );
    }

    user.emailConfirmedAt = new Date();
    user.emailConfirmationTokenHash = null;
    user.emailConfirmationExpiresAt = null;
    user.status = user.role === Role.STUDENT ? UserStatus.PENDING_VERIFICATION : UserStatus.ACTIVE;
    const saved = await this.usersService.save(user);

    return {
      message: 'Email confirmed successfully.',
      user: this.usersService.toPublicUser(saved),
    };
  }

  async resendConfirmation(email: string): Promise<{ message: string }> {
    const user = await this.usersService.findByEmail(email);
    if (
      user?.status === UserStatus.PENDING_EMAIL &&
      (await this.mayRequestMail(user.id, RESEND_TEMPLATE))
    ) {
      const token = this.createToken();
      user.emailConfirmationTokenHash = this.hashToken(token);
      user.emailConfirmationExpiresAt = this.addHours(new Date(), EMAIL_TOKEN_HOURS);
      await this.usersService.save(user);
      await this.sendMail(this.confirmationMail(user, token, RESEND_TEMPLATE));
    }

    return { message: 'If the account is eligible, a confirmation message has been created.' };
  }

  async login(
    dto: LoginDto,
    userAgent?: string,
    ipAddress?: string,
  ): Promise<TokenPair & { user: PublicUser }> {
    const user = await this.usersService.findByEmailWithPassword(dto.email);
    // Always compare a hash, so unknown addresses take as long as real ones.
    const passwordMatches = await bcrypt.compare(
      dto.password,
      user?.passwordHash ?? (await this.unknownUserHash),
    );

    if (
      !user ||
      !this.mayHoldSession(user) ||
      (user.lockedUntil && user.lockedUntil > new Date())
    ) {
      throw new UnauthorizedException(LOGIN_FAILED);
    }

    if (!passwordMatches) await this.rejectLogin(user, LOGIN_FAILED);
    if (user.totpEnabledAt) {
      if (!dto.twoFactorCode) {
        throw new UnauthorizedException({
          type: 'https://skillbridge.local/problems/two-factor-required',
          title: 'Two-factor code required',
          message: 'Enter the code from your authenticator app, or a recovery code.',
        });
      }
      if (!(await this.twoFactorService.verifyLogin(user.id, dto.twoFactorCode))) {
        await this.rejectLogin(user, 'The two-factor code is not correct or was already used.');
      }
    }

    await this.usersService.recordSuccessfulLogin(user.id);
    const tokens = await this.issueTokens(
      this.refreshTokenRepository.manager,
      user,
      undefined,
      userAgent,
      ipAddress,
    );
    return { ...tokens, user: this.usersService.toPublicUser(user) };
  }

  async refresh(
    rawToken: string,
    userAgent?: string,
    ipAddress?: string,
  ): Promise<TokenPair & { user: PublicUser }> {
    const payload = await this.readRefreshToken(rawToken);
    if (!payload) throw new UnauthorizedException('Invalid refresh token.');

    // The row lock makes simultaneous uses of one token run in turn, so only the first succeeds.
    const outcome = await this.dataSource.transaction(async (manager) => {
      const sessions = manager.getRepository(RefreshToken);
      const session = await sessions.findOne({
        where: { id: payload.sessionId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!session || session.userId !== payload.sub || !this.matches(rawToken, session)) {
        return { kind: 'invalid' as const };
      }

      if (session.revokedAt) {
        if (!session.replacedByTokenId) return { kind: 'invalid' as const };
        await this.revokeSessions(manager, { familyId: session.familyId });
        await this.usersService.invalidateAccessTokens(session.userId, manager);
        return { kind: 'reused' as const, userId: session.userId };
      }

      const user = await manager.getRepository(User).findOne({ where: { id: session.userId } });
      if (session.expiresAt < new Date() || !user || !this.mayHoldSession(user)) {
        await this.revokeSessions(manager, { familyId: session.familyId });
        return { kind: 'invalid' as const };
      }

      const tokens = await this.issueTokens(manager, user, session.familyId, userAgent, ipAddress);
      const now = new Date();
      await sessions.update(
        { id: session.id },
        { revokedAt: now, lastUsedAt: now, replacedByTokenId: tokens.sessionId },
      );
      return { kind: 'rotated' as const, tokens, user };
    });

    if (outcome.kind === 'reused') {
      await this.notifyTokenReuse(outcome.userId);
      throw new UnauthorizedException('This session is no longer valid. Log in again.');
    }
    if (outcome.kind === 'invalid') throw new UnauthorizedException('Invalid refresh token.');
    return { ...outcome.tokens, user: this.usersService.toPublicUser(outcome.user) };
  }

  /** Safe to repeat, and does not reveal whether the token was valid. */
  async logout(rawToken: string | undefined): Promise<void> {
    const payload = rawToken ? await this.readRefreshToken(rawToken) : null;
    if (!payload) return;
    await this.revokeSessions(this.refreshTokenRepository.manager, {
      id: payload.sessionId,
      userId: payload.sub,
    });
  }

  async listSessions(userId: string, rawToken?: string): Promise<SessionView[]> {
    const current = rawToken ? await this.readRefreshToken(rawToken) : null;
    const sessions = await this.refreshTokenRepository.find({
      where: { userId, revokedAt: IsNull(), expiresAt: MoreThan(new Date()) },
      order: { createdAt: 'DESC' },
      take: 100,
    });

    return sessions.map((session) => ({
      id: session.id,
      current: session.id === current?.sessionId,
      userAgent: session.userAgent,
      ipAddress: session.ipAddress,
      createdAt: session.createdAt,
      lastUsedAt: session.lastUsedAt,
      expiresAt: session.expiresAt,
    }));
  }

  async revokeSession(userId: string, sessionId: string): Promise<void> {
    const revoked = await this.revokeSessions(this.refreshTokenRepository.manager, {
      id: sessionId,
      userId,
    });
    if (revoked === 0) throw new NotFoundException('Active session not found.');
  }

  async revokeAllSessions(userId: string): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      await this.revokeSessions(manager, { userId });
      await this.usersService.invalidateAccessTokens(userId, manager);
    });
    this.domainEvents.signal('account.closed', { userId });
  }

  /** Ends every session as part of a larger change, such as a suspension. */
  async closeAccountSessions(manager: EntityManager, userId: string): Promise<void> {
    await this.revokeSessions(manager, { userId });
    await this.usersService.invalidateAccessTokens(userId, manager);
  }

  async forgotPassword(dto: ForgotPasswordDto): Promise<{ message: string }> {
    const user = await this.usersService.findByEmail(dto.email);
    if (
      user &&
      user.status !== UserStatus.DELETED &&
      (await this.mayRequestMail(user.id, RESET_TEMPLATE))
    ) {
      const token = this.createToken();
      user.passwordResetTokenHash = this.hashToken(token);
      user.passwordResetExpiresAt = this.addMinutes(new Date(), PASSWORD_RESET_MINUTES);
      await this.usersService.save(user);
      const subject = 'Reset your SkillBridge demo password';
      await this.sendMail({
        userId: user.id,
        recipientEmail: user.email,
        subject,
        template: RESET_TEMPLATE,
        body: this.linkBody(subject, 'reset-password', token),
      });
    }

    return { message: 'If the account exists, a password reset message has been created.' };
  }

  async resetPassword(dto: ResetPasswordDto): Promise<{ message: string }> {
    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);
    const userId = await this.dataSource.transaction(async (manager) => {
      const id = await this.usersService.consumePasswordReset(
        manager,
        this.hashToken(dto.token),
        passwordHash,
      );
      if (id) await this.revokeSessions(manager, { userId: id });
      return id;
    });
    if (!userId) {
      throw new UnauthorizedException('The reset link is invalid or expired. Request a new one.');
    }
    return { message: 'Password reset successfully. Log in with your new password.' };
  }

  /** Counts the failure, warns the owner when it locks the account, and always throws. */
  private async rejectLogin(user: User, message: string): Promise<never> {
    if (await this.usersService.recordFailedLogin(user.id)) {
      await this.sendMail({
        userId: user.id,
        recipientEmail: user.email,
        subject: 'Your SkillBridge account is temporarily locked',
        template: 'account-locked',
        body:
          `There were several failed login attempts, so your account is locked for ${LOCK_MINUTES} minutes.\n\n` +
          'If this was not you, reset your password.',
      });
    }
    throw new UnauthorizedException(message);
  }

  private async issueTokens(
    manager: EntityManager,
    user: User,
    existingFamilyId?: string,
    userAgent?: string,
    ipAddress?: string,
  ): Promise<TokenPair> {
    const [ids] = (await manager.query(
      `SELECT
         skillbridge_next_id('SES', 'skillbridge_session_seq'::regclass) AS "sessionId",
         COALESCE($1::varchar, skillbridge_next_id('FAM', 'skillbridge_session_family_seq'::regclass)) AS "familyId"`,
      [existingFamilyId ?? null],
    )) as Array<{ sessionId: string; familyId: string }>;
    const { sessionId, familyId } = ids;

    const accessPayload: AccessTokenPayload = {
      sub: user.id,
      email: user.email,
      role: user.role,
      version: user.tokenVersion,
      type: 'access',
    };
    const refreshPayload: RefreshTokenPayload = {
      sub: user.id,
      sessionId,
      familyId,
      type: 'refresh',
    };
    const accessToken = await this.jwtService.signAsync(accessPayload);
    const refreshToken = await this.jwtService.signAsync(refreshPayload, {
      secret: this.refreshSecret,
      expiresIn: `${REFRESH_TOKEN_DAYS}d`,
    });

    await manager.getRepository(RefreshToken).insert({
      id: sessionId,
      userId: user.id,
      tokenHash: this.hashToken(refreshToken),
      familyId,
      expiresAt: this.addHours(new Date(), REFRESH_TOKEN_DAYS * 24),
      userAgent: userAgent?.slice(0, 500) ?? null,
      ipAddress: ipAddress?.slice(0, 64) ?? null,
      lastUsedAt: new Date(),
    });

    return { accessToken, refreshToken, sessionId };
  }

  private async readRefreshToken(rawToken: string): Promise<RefreshTokenPayload | null> {
    try {
      const payload = await this.jwtService.verifyAsync<RefreshTokenPayload>(rawToken, {
        secret: this.refreshSecret,
      });
      return payload.type === 'refresh' ? payload : null;
    } catch {
      return null;
    }
  }

  private matches(rawToken: string, session: RefreshToken): boolean {
    const expected = Buffer.from(session.tokenHash);
    const actual = Buffer.from(this.hashToken(rawToken));
    return expected.length === actual.length && timingSafeEqual(expected, actual);
  }

  private mayHoldSession(user: User): boolean {
    return ![UserStatus.PENDING_EMAIL, UserStatus.SUSPENDED, UserStatus.DELETED].includes(
      user.status,
    );
  }

  private async revokeSessions(
    manager: EntityManager,
    where: { id?: string; userId?: string; familyId?: string },
  ): Promise<number> {
    const result = await manager
      .getRepository(RefreshToken)
      .update({ ...where, revokedAt: IsNull() }, { revokedAt: new Date() });
    return result.affected ?? 0;
  }

  private async notifyTokenReuse(userId: string): Promise<void> {
    const user = await this.usersService.findById(userId);
    if (!user) return;
    await this.sendMail({
      userId: user.id,
      recipientEmail: user.email,
      subject: 'A SkillBridge session was closed for your safety',
      template: 'session-reuse-detected',
      body:
        'An old login session was used again, which can mean that someone copied it. ' +
        'We closed that session.\n\nLog in again. If you do not recognise this, reset your password.',
    });
  }

  private async mayRequestMail(userId: string, template: string): Promise<boolean> {
    const oneHourAgo = this.addHours(new Date(), -1);
    return (await this.mailService.countSince(userId, template, oneHourAgo)) < MAX_MAILS_PER_HOUR;
  }

  /** A mail failure must not undo the action or reveal that the account exists. */
  private async sendMail(message: MailMessage): Promise<void> {
    try {
      await this.mailService.send(message);
    } catch (error) {
      this.logger.error(`Could not send "${message.template}" mail.`, (error as Error).stack);
    }
  }

  private confirmationMail(user: User, token: string, template: string): MailMessage {
    const subject = 'Confirm your SkillBridge demo account';
    return {
      userId: user.id,
      recipientEmail: user.email,
      subject,
      template,
      body: this.linkBody(subject, 'confirm-email', token),
    };
  }

  private linkBody(title: string, path: string, token: string): string {
    const origin = this.configService.get<string>('frontendOrigin') ?? 'http://localhost:3000';
    return `${title}\n\nOpen this demo link:\n${origin}/${path}?token=${token}\n\nToken: ${token}`;
  }

  private createToken(): string {
    return randomBytes(32).toString('hex');
  }

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  private get refreshSecret(): string {
    return (
      this.configService.get<string>('jwt.refreshSecret') ?? 'skillbridge-local-refresh-secret'
    );
  }

  private addMinutes(date: Date, minutes: number): Date {
    return new Date(date.getTime() + minutes * 60 * 1000);
  }

  private addHours(date: Date, hours: number): Date {
    return this.addMinutes(date, hours * 60);
  }
}
