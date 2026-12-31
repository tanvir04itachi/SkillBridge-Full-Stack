import {
  ConflictException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcrypt';
import { createHash, randomBytes } from 'node:crypto';
import { IsNull, Repository } from 'typeorm';

import { Role } from '@/common/enums/role.enum';
import { UserStatus } from '@/common/enums/user-status.enum';
import { ClientProfile } from '@/database/entities/client-profile.entity';
import { RefreshToken } from '@/database/entities/refresh-token.entity';
import { StudentProfile } from '@/database/entities/student-profile.entity';
import { User } from '@/database/entities/user.entity';
import { MailPort, MAIL_PORT } from '@/mail/ports/mail.port';
import { ConfirmEmailDto } from '@/auth/dto/confirm-email.dto';
import { ForgotPasswordDto } from '@/auth/dto/forgot-password.dto';
import { LoginDto } from '@/auth/dto/login.dto';
import { RegisterDto } from '@/auth/dto/register.dto';
import { ResetPasswordDto } from '@/auth/dto/reset-password.dto';
import { UsersService, PublicUser } from '@/users/users.service';

interface AccessTokenPayload {
  sub: string;
  email: string;
  role: Role;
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

const EMAIL_TOKEN_HOURS = 24;
const PASSWORD_RESET_MINUTES = 15;
const REFRESH_TOKEN_DAYS = 7;
const MAX_FAILED_LOGINS = 6;
const LOCK_MINUTES = 15;
const BCRYPT_ROUNDS = 12;

@Injectable()
export class AuthService {
  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    @Inject(MAIL_PORT) private readonly mailPort: MailPort,
    @InjectRepository(RefreshToken)
    private readonly refreshTokenRepository: Repository<RefreshToken>,
    @InjectRepository(StudentProfile)
    private readonly studentProfileRepository: Repository<StudentProfile>,
    @InjectRepository(ClientProfile)
    private readonly clientProfileRepository: Repository<ClientProfile>,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
  ) {}

  async register(dto: RegisterDto): Promise<{ message: string; user: PublicUser }> {
    const email = this.usersService.normalizeEmail(dto.email);
    const existing = await this.usersService.findByEmail(email, true);
    if (existing) {
      throw new ConflictException('Unable to create an account with these details.');
    }

    if (dto.role === Role.CLIENT && !dto.organizationName?.trim()) {
      throw new ConflictException('Organization name is required for client registration.');
    }

    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);
    const confirmationToken = this.createToken();
    const user = await this.usersService.create({
      email,
      passwordHash,
      fullName: dto.fullName.trim(),
      role: dto.role,
      status: UserStatus.PENDING_EMAIL,
      organizationName: dto.organizationName?.trim() ?? null,
      emailConfirmedAt: null,
      verifiedAt: null,
      failedLoginCount: 0,
      lockedUntil: null,
      emailConfirmationTokenHash: this.hashToken(confirmationToken),
      emailConfirmationExpiresAt: this.addHours(new Date(), EMAIL_TOKEN_HOURS),
      passwordResetTokenHash: null,
      passwordResetExpiresAt: null,
      lastLoginAt: null,
    });

    if (dto.role === Role.STUDENT) {
      await this.studentProfileRepository.save(
        this.studentProfileRepository.create({ userId: user.id }),
      );
    } else {
      await this.clientProfileRepository.save(
        this.clientProfileRepository.create({
          userId: user.id,
          organizationName: dto.organizationName!.trim(),
        }),
      );
    }

    await this.mailPort.send({
      userId: user.id,
      recipientEmail: user.email,
      subject: 'Confirm your SkillBridge demo account',
      template: 'account-confirmation',
      body: this.buildLinkMessage(
        'Confirm your SkillBridge demo account',
        `${this.frontendOrigin}/confirm-email?token=${confirmationToken}`,
        confirmationToken,
      ),
    });

    return {
      message: 'Registration successful. Check the simulated mail inbox to confirm your account.',
      user: await this.usersService.toPublicUser(user),
    };
  }

  async confirmEmail(dto: ConfirmEmailDto): Promise<{ message: string; user: PublicUser }> {
    const user = await this.usersService.findByEmailConfirmationHash(this.hashToken(dto.token));
    if (!user || !user.emailConfirmationExpiresAt || user.emailConfirmationExpiresAt < new Date()) {
      throw new UnauthorizedException('The confirmation token is invalid or expired.');
    }

    user.emailConfirmedAt = new Date();
    user.emailConfirmationTokenHash = null;
    user.emailConfirmationExpiresAt = null;
    user.status = user.role === Role.STUDENT ? UserStatus.PENDING_VERIFICATION : UserStatus.ACTIVE;
    const saved = await this.usersService.save(user);

    return {
      message: 'Email confirmed successfully.',
      user: await this.usersService.toPublicUser(saved),
    };
  }

  async resendConfirmation(emailInput: string): Promise<{ message: string }> {
    const user = await this.usersService.findByEmail(emailInput);
    if (user && user.status === UserStatus.PENDING_EMAIL) {
      const token = this.createToken();
      user.emailConfirmationTokenHash = this.hashToken(token);
      user.emailConfirmationExpiresAt = this.addHours(new Date(), EMAIL_TOKEN_HOURS);
      await this.usersService.save(user);
      await this.mailPort.send({
        userId: user.id,
        recipientEmail: user.email,
        subject: 'Confirm your SkillBridge demo account',
        template: 'account-confirmation',
        body: this.buildLinkMessage(
          'Confirm your SkillBridge demo account',
          `${this.frontendOrigin}/confirm-email?token=${token}`,
          token,
        ),
      });
    }

    return { message: 'If the account is eligible, a confirmation message has been created.' };
  }

  async login(
    dto: LoginDto,
    userAgent?: string,
    ipAddress?: string,
  ): Promise<TokenPair & { user: PublicUser }> {
    const user = await this.usersService.findByEmailWithPassword(dto.email);
    if (
      !user ||
      user.status === UserStatus.DELETED ||
      user.status === UserStatus.SUSPENDED ||
      user.status === UserStatus.PENDING_EMAIL
    ) {
      throw new UnauthorizedException('Invalid email or password.');
    }

    if (user.lockedUntil && user.lockedUntil > new Date()) {
      throw new HttpException(
        'Account temporarily locked. Try again later.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const passwordMatches = await bcrypt.compare(dto.password, user.passwordHash);
    if (!passwordMatches) {
      await this.recordFailedLogin(user);
      throw new UnauthorizedException('Invalid email or password.');
    }

    user.failedLoginCount = 0;
    user.lockedUntil = null;
    user.lastLoginAt = new Date();
    const saved = await this.usersService.save(user);
    const tokens = await this.issueTokens(saved, undefined, userAgent, ipAddress);

    return { ...tokens, user: await this.usersService.toPublicUser(saved) };
  }

  async refresh(
    rawToken: string,
    userAgent?: string,
    ipAddress?: string,
  ): Promise<TokenPair & { user: PublicUser }> {
    let payload: RefreshTokenPayload;
    try {
      payload = await this.jwtService.verifyAsync<RefreshTokenPayload>(rawToken, {
        secret: this.refreshSecret,
      });
    } catch {
      throw new UnauthorizedException('Invalid refresh token.');
    }

    if (payload.type !== 'refresh') {
      throw new UnauthorizedException('Invalid refresh token.');
    }

    const session = await this.refreshTokenRepository.findOne({
      where: { id: payload.sessionId },
      relations: { user: true },
    });
    if (!session || session.userId !== payload.sub) {
      throw new UnauthorizedException('Invalid refresh token.');
    }

    if (session.revokedAt || session.expiresAt < new Date()) {
      await this.revokeFamily(session.familyId);
      throw new UnauthorizedException('Refresh token reuse detected or token expired.');
    }

    if (!(await bcrypt.compare(rawToken, session.tokenHash))) {
      await this.revokeFamily(session.familyId);
      throw new UnauthorizedException('Refresh token reuse detected.');
    }

    session.revokedAt = new Date();
    session.lastUsedAt = new Date();
    await this.refreshTokenRepository.save(session);
    const tokens = await this.issueTokens(session.user, session.familyId, userAgent, ipAddress);
    session.replacedByTokenId = tokens.sessionId;
    await this.refreshTokenRepository.save(session);

    return { ...tokens, user: await this.usersService.toPublicUser(session.user) };
  }

  async logout(rawToken: string | undefined): Promise<void> {
    if (!rawToken) return;

    try {
      const payload = await this.jwtService.verifyAsync<RefreshTokenPayload>(rawToken, {
        secret: this.refreshSecret,
      });
      await this.refreshTokenRepository.update(
        { id: payload.sessionId, revokedAt: IsNull() },
        { revokedAt: new Date(), lastUsedAt: new Date() },
      );
    } catch {
      // Logout is intentionally idempotent and does not reveal token state.
    }
  }

  async listSessions(userId: string): Promise<Array<Record<string, unknown>>> {
    const sessions = await this.refreshTokenRepository.find({
      where: { userId },
      order: { createdAt: 'DESC' },
    });

    return sessions.map((session) => ({
      id: session.id,
      userAgent: session.userAgent,
      ipAddress: session.ipAddress,
      createdAt: session.createdAt,
      lastUsedAt: session.lastUsedAt,
      expiresAt: session.expiresAt,
      revokedAt: session.revokedAt,
    }));
  }

  async revokeSession(userId: string, sessionId: string): Promise<void> {
    const session = await this.refreshTokenRepository.findOne({ where: { id: sessionId, userId } });
    if (!session) {
      throw new UnauthorizedException('Session not found.');
    }

    session.revokedAt = new Date();
    await this.refreshTokenRepository.save(session);
  }

  async forgotPassword(dto: ForgotPasswordDto): Promise<{ message: string }> {
    const user = await this.usersService.findByEmail(dto.email);
    if (user && user.status !== UserStatus.DELETED) {
      const token = this.createToken();
      user.passwordResetTokenHash = this.hashToken(token);
      user.passwordResetExpiresAt = this.addMinutes(new Date(), PASSWORD_RESET_MINUTES);
      await this.usersService.save(user);
      await this.mailPort.send({
        userId: user.id,
        recipientEmail: user.email,
        subject: 'Reset your SkillBridge demo password',
        template: 'password-reset',
        body: this.buildLinkMessage(
          'Reset your SkillBridge demo password',
          `${this.frontendOrigin}/reset-password?token=${token}`,
          token,
        ),
      });
    }

    return { message: 'If the account exists, a password reset message has been created.' };
  }

  async resetPassword(dto: ResetPasswordDto): Promise<{ message: string }> {
    const user = await this.usersService.findByPasswordResetHash(this.hashToken(dto.token));
    if (!user || !user.passwordResetExpiresAt || user.passwordResetExpiresAt < new Date()) {
      throw new UnauthorizedException('The password reset token is invalid or expired.');
    }

    user.passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);
    user.passwordResetTokenHash = null;
    user.passwordResetExpiresAt = null;
    await this.usersService.save(user);
    await this.revokeAllSessions(user.id);
    return { message: 'Password reset successfully.' };
  }

  private async issueTokens(
    user: User,
    existingFamilyId?: string,
    userAgent?: string,
    ipAddress?: string,
  ): Promise<TokenPair> {
    const accessPayload: AccessTokenPayload = {
      sub: user.id,
      email: user.email,
      role: user.role,
      type: 'access',
    };
    const [generatedIds] = (await this.refreshTokenRepository.query(
      `SELECT
         skillbridge_next_id('SES', 'skillbridge_session_seq'::regclass) AS "sessionId",
         COALESCE($1::varchar, skillbridge_next_id('FAM', 'skillbridge_session_family_seq'::regclass)) AS "familyId"`,
      [existingFamilyId ?? null],
    )) as Array<{ sessionId: string; familyId: string }>;
    const { sessionId, familyId } = generatedIds;
    const refreshPayload: RefreshTokenPayload = {
      sub: user.id,
      sessionId,
      familyId,
      type: 'refresh',
    };
    const accessToken = await this.jwtService.signAsync(accessPayload);
    const refreshToken = await this.jwtService.signAsync(refreshPayload, {
      secret: this.refreshSecret,
      expiresIn: '7d',
    });
    const session = this.refreshTokenRepository.create({
      id: sessionId,
      userId: user.id,
      tokenHash: await bcrypt.hash(refreshToken, BCRYPT_ROUNDS),
      familyId,
      expiresAt: this.addDays(new Date(), REFRESH_TOKEN_DAYS),
      revokedAt: null,
      replacedByTokenId: null,
      userAgent: userAgent?.slice(0, 500) ?? null,
      ipAddress: ipAddress?.slice(0, 64) ?? null,
      lastUsedAt: new Date(),
    });
    await this.refreshTokenRepository.save(session);

    return { accessToken, refreshToken, sessionId };
  }

  private async recordFailedLogin(user: User): Promise<void> {
    user.failedLoginCount += 1;
    if (user.failedLoginCount >= MAX_FAILED_LOGINS) {
      user.failedLoginCount = 0;
      user.lockedUntil = this.addMinutes(new Date(), LOCK_MINUTES);
    }
    await this.usersService.save(user);
  }

  private async revokeAllSessions(userId: string): Promise<void> {
    await this.refreshTokenRepository.update(
      { userId, revokedAt: IsNull() },
      { revokedAt: new Date() },
    );
  }

  private async revokeFamily(familyId: string): Promise<void> {
    await this.refreshTokenRepository.update(
      { familyId, revokedAt: IsNull() },
      { revokedAt: new Date() },
    );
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

  private get frontendOrigin(): string {
    return this.configService.get<string>('frontendOrigin') ?? 'http://localhost:3000';
  }

  private buildLinkMessage(title: string, link: string, token: string): string {
    return `${title}\n\nOpen this demo link:\n${link}\n\nToken: ${token}`;
  }

  private addMinutes(date: Date, minutes: number): Date {
    return new Date(date.getTime() + minutes * 60 * 1000);
  }

  private addHours(date: Date, hours: number): Date {
    return this.addMinutes(date, hours * 60);
  }

  private addDays(date: Date, days: number): Date {
    return this.addHours(date, days * 24);
  }
}
