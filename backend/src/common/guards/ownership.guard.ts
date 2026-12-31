import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';

import { AuthenticatedUser } from '@/common/types/authenticated-user.type';

@Injectable()
export class OwnershipGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<{
      user?: AuthenticatedUser;
      params?: Record<string, string>;
    }>();
    const userId = request.user?.id;
    const resourceUserId = request.params?.userId;

    if (!resourceUserId) {
      return true;
    }

    return userId === resourceUserId;
  }
}
