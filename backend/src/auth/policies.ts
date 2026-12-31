import { PolicyName } from '@/database/entities/policy-acceptance.entity';

/** Raise a version here whenever the published text changes. */
export const CURRENT_POLICIES: ReadonlyArray<{ policy: PolicyName; version: string }> = [
  { policy: 'TERMS', version: '1.0' },
  { policy: 'PRIVACY', version: '1.0' },
];
