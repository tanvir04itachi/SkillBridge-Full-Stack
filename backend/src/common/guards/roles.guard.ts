import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { ROLES_KEY } from '@/common/decorators/roles.decorator';
import { Role } from '@/common/enums/role.enum';
import { AuthenticatedUser } from '@/common/types/authenticated-user.type';

const STAFF = [Role.MODERATOR, Role.ADMIN];

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<Role[] | undefined>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!requiredRoles || requiredRoles.length === 0) return true;

    const { user } = context.switchToHttp().getRequest<{ user?: AuthenticatedUser }>();
    if (!user || !requiredRoles.includes(user.role)) return false;

    // Staff can sign in without two-factor only to set it up (FR-05.1).
    if (STAFF.includes(user.role) && !user.twoFactorEnabled) {
      throw new ForbiddenException({
        type: 'https://skillbridge.local/problems/two-factor-setup-required',
        title: 'Two-factor login required',
        message: 'Staff accounts must turn on two-factor login before using this feature.',
      });
    }
    return true;
  }
}
