import { ExecutionContext } from '@nestjs/common';

import { OwnershipGuard } from '@/common/guards/ownership.guard';

describe('OwnershipGuard', () => {
  it('allows matching resource ownership', () => {
    const context = {
      switchToHttp: () => ({
        getRequest: () => ({ user: { id: 'user-1' }, params: { userId: 'user-1' } }),
      }),
    } as unknown as ExecutionContext;
    expect(new OwnershipGuard().canActivate(context)).toBe(true);
  });

  it('rejects a different resource owner', () => {
    const context = {
      switchToHttp: () => ({
        getRequest: () => ({ user: { id: 'user-1' }, params: { userId: 'user-2' } }),
      }),
    } as unknown as ExecutionContext;
    expect(new OwnershipGuard().canActivate(context)).toBe(false);
  });
});
