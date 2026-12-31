import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';

import { UserStatus } from '@/common/enums/user-status.enum';
import { AuthenticatedUser } from '@/common/types/authenticated-user.type';
import { UsersService } from '@/users/users.service';

interface JwtPayload {
  sub: string;
  email: string;
  role: AuthenticatedUser['role'];
  type: 'access';
}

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

  async validate(payload: JwtPayload): Promise<AuthenticatedUser> {
    if (payload.type !== 'access') {
      throw new UnauthorizedException('Invalid access token.');
    }

    const user = await this.usersService.findById(payload.sub);
    if (!user || user.status === UserStatus.SUSPENDED || user.status === UserStatus.DELETED) {
      throw new UnauthorizedException('Account is not available.');
    }

    return {
      id: user.id,
      email: user.email,
      role: user.role,
      status: user.status,
      verifiedAt: user.verifiedAt,
    };
  }
}
