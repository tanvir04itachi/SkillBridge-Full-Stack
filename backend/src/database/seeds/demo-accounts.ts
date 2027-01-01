/** Public demo values. The seed refuses to run in production. */
export const DEMO_PASSWORD = 'DemoPass!123';

export const DEMO_STAFF = {
  admin: { email: 'admin@skillbridge.demo', totpSecret: 'SKILLBRIDGEDEMOADMINSECRET234567' },
  moderator: {
    email: 'moderator@skillbridge.demo',
    totpSecret: 'SKILLBRIDGEDEMOMODERATORKEY23456',
  },
} as const;
