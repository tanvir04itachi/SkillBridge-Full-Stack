import type { Role } from '@/lib/api/types';

/** Public values of the demo data, the same as in the seed of the backend. */
export const DEMO_PASSWORD = 'DemoPass!123';

export const DEMO_ACCOUNTS = [
  { key: 'student', email: 'student.one@aiub.demo', role: 'STUDENT' },
  { key: 'pending', email: 'pending.student@example.test', role: 'STUDENT' },
  { key: 'rejected', email: 'rejected.student@example.test', role: 'STUDENT' },
  { key: 'client', email: 'client.one@skillbridge.demo', role: 'CLIENT' },
  { key: 'moderator', email: 'moderator@skillbridge.demo', role: 'MODERATOR' },
  { key: 'admin', email: 'admin@skillbridge.demo', role: 'ADMIN' },
] as const satisfies { key: string; email: string; role: Role }[];

/** Fills in the login form. Only accounts of the list above are accepted from the address. */
export const findDemoAccount = (key: string | null) =>
  DEMO_ACCOUNTS.find((account) => account.key === key);
