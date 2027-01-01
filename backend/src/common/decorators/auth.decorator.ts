import { applyDecorators, createParamDecorator, ExecutionContext, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiResponse } from '@nestjs/swagger';
import { Request } from 'express';

import { Roles } from '@/common/decorators/roles.decorator';
import { Role } from '@/common/enums/role.enum';
import { JwtAuthGuard } from '@/common/guards/jwt-auth.guard';
import { OptionalJwtAuthGuard } from '@/common/guards/optional-jwt-auth.guard';
import { RolesGuard } from '@/common/guards/roles.guard';
import { UserActor } from '@/common/types/actor.type';
import { AuthenticatedUser } from '@/common/types/authenticated-user.type';

/** Requires a signed-in user and, when roles are given, one of those roles. */
export function Auth(...roles: Role[]) {
  return applyDecorators(
    Roles(...roles),
    UseGuards(JwtAuthGuard, RolesGuard),
    ApiBearerAuth('access-token'),
    ApiResponse({ status: 401, description: 'Sign in first.' }),
    ApiResponse({ status: 403, description: 'This account may not do this.' }),
  );
}

export const Staff = () => Auth(Role.MODERATOR, Role.ADMIN);

/** Public endpoint that shows more to a signed-in user. */
export function OptionalAuth() {
  return applyDecorators(UseGuards(OptionalJwtAuthGuard), ApiBearerAuth('access-token'));
}

function readActor(context: ExecutionContext): UserActor | null {
  const request = context.switchToHttp().getRequest<Request & { user?: AuthenticatedUser }>();
  const { user } = request;
  return user ? { id: user.id, role: user.role, ipAddress: request.ip ?? null } : null;
}

export const CurrentActor = createParamDecorator(
  (_data: unknown, context: ExecutionContext): UserActor => readActor(context) as UserActor,
);

export const OptionalActor = createParamDecorator(
  (_data: unknown, context: ExecutionContext): UserActor | null => readActor(context),
);
