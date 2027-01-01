// Every value has a local default, so this only looks complex.
// eslint-disable-next-line complexity
export default () => ({
  nodeEnv: process.env.NODE_ENV ?? 'development',
  port: Number(process.env.PORT ?? 4000),
  frontendOrigin: process.env.FRONTEND_ORIGIN ?? 'http://localhost:3000',
  database: {
    host: process.env.DATABASE_HOST ?? 'localhost',
    port: Number(process.env.DATABASE_PORT ?? 5432),
    name: process.env.DATABASE_NAME ?? 'skillbridge',
    username: process.env.DATABASE_USER ?? 'postgres',
    password: process.env.DATABASE_PASSWORD ?? '1234',
  },
  mail: {
    host: process.env.MAIL_HOST ?? 'smtp.gmail.com',
    port: Number(process.env.MAIL_PORT ?? 587),
    user: process.env.MAIL_USER ?? '',
    password: process.env.MAIL_PASS ?? '',
    from: process.env.MAIL_FROM ?? '',
    secure: process.env.MAIL_SECURE === 'true',
    mode: process.env.MAIL_MODE ?? 'mock',
  },
  jwt: {
    accessSecret: process.env.JWT_ACCESS_SECRET ?? 'skillbridge-local-access-secret',
    refreshSecret: process.env.JWT_REFRESH_SECRET ?? 'skillbridge-local-refresh-secret',
    accessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN ?? '15m',
    refreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN ?? '7d',
  },
  encryptionKey: process.env.DATA_ENCRYPTION_KEY ?? 'skillbridge-local-encryption-key',
  payments: {
    webhookSecret: process.env.PAYMENT_WEBHOOK_SECRET ?? 'skillbridge-local-webhook-secret',
  },
  backgroundJobs: process.env.BACKGROUND_JOBS !== 'false',
  uploads: {
    directory: process.env.UPLOAD_DIR ?? './uploads',
  },
  rateLimit: {
    authPerMinute: Number(process.env.AUTH_RATE_LIMIT ?? 5),
  },
  cookie: {
    name: process.env.REFRESH_COOKIE_NAME ?? 'skillbridge_refresh_token',
    secure: process.env.COOKIE_SECURE === 'true',
    domain: process.env.COOKIE_DOMAIN || undefined,
  },
});
