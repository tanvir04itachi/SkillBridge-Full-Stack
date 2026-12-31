import { ExecutionContext } from '@nestjs/common';

import { Role } from '@/common/enums/role.enum';
import { UserStatus } from '@/common/enums/user-status.enum';
import { VerifiedStudentGuard } from '@/common/guards/verified-student.guard';

describe('VerifiedStudentGuard', () => {
  const contextFor = (user: object): ExecutionContext =>
    ({
      switchToHttp: () => ({ getRequest: () => ({ user }) }),
    }) as unknown as ExecutionContext;

  it('allows an active verified student', () => {
    const user = { role: Role.STUDENT, status: UserStatus.ACTIVE, verifiedAt: new Date() };
    expect(new VerifiedStudentGuard().canActivate(contextFor(user))).toBe(true);
  });

  it('blocks an unverified student', () => {
    const user = { role: Role.STUDENT, status: UserStatus.PENDING_VERIFICATION, verifiedAt: null };
    expect(() => new VerifiedStudentGuard().canActivate(contextFor(user))).toThrow(
      'Student verification is required for this action.',
    );
  });
});
