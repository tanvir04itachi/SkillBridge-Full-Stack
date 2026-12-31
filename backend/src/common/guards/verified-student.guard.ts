import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';

import { Role } from '@/common/enums/role.enum';
import { UserStatus } from '@/common/enums/user-status.enum';
import { AuthenticatedUser } from '@/common/types/authenticated-user.type';

@Injectable()
export class VerifiedStudentGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<{ user?: AuthenticatedUser }>();
    const user = request.user;

    if (
      !user ||
      user.role !== Role.STUDENT ||
      user.status !== UserStatus.ACTIVE ||
      !user.verifiedAt
    ) {
      throw new ForbiddenException('Student verification is required for this action.');
    }

    return true;
  }
}
