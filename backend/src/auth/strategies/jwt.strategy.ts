import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';

import { AccessTokenPayload } from '@/auth/auth.service';
import { UserStatus } from '@/common/enums/user-status.enum';
import { AuthenticatedUser } from '@/common/types/authenticated-user.type';
import { UsersService } from '@/users/users.service';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    configService: ConfigService,
    private readonly usersService: UsersService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey:
        configService.get<string>('jwt.accessSecret') ?? 'skillbridge-local-access-secret',
    });
  }

  async validate(payload: AccessTokenPayload): Promise<AuthenticatedUser> {
    if (payload.type !== 'access') {
      throw new UnauthorizedException('Invalid access token.');
    }

    const user = await this.usersService.findByIdWithStudentProfile(payload.sub);
    if (
      !user ||
      user.status === UserStatus.SUSPENDED ||
      user.status === UserStatus.DELETED ||
      user.tokenVersion !== payload.version
    ) {
      throw new UnauthorizedException('Account is not available.');
    }

    return {
      id: user.id,
      email: user.email,
      role: user.role,
      status: user.status,
      verifiedAt: user.verifiedAt,
      graduationDate: user.studentProfile?.graduationDate ?? null,
      twoFactorEnabled: user.totpEnabledAt !== null,
    };
  }
}
