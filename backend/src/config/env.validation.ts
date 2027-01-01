const DEVELOPMENT_SECRET_PATTERN = /local|change|replace|example|your|demo|dev/i;
const MIN_SECRET_LENGTH = 32;

function requirePositiveInteger(name: string, value: unknown, fallback: number, max: number): void {
  const parsed = Number(value ?? fallback);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > max) {
    throw new Error(`${name} must be a whole number between 1 and ${max}.`);
  }
}

export function validateEnvironment(config: Record<string, unknown>): Record<string, unknown> {
  requirePositiveInteger('PORT', config.PORT, 4000, 65535);
  requirePositiveInteger('DATABASE_PORT', config.DATABASE_PORT, 5432, 65535);
  requirePositiveInteger('AUTH_RATE_LIMIT', config.AUTH_RATE_LIMIT, 5, 100000);

  const mailMode = config.MAIL_MODE ?? 'mock';
  if (mailMode !== 'mock' && mailMode !== 'smtp') {
    throw new Error('MAIL_MODE must be either "mock" or "smtp".');
  }

  if (config.NODE_ENV === 'production') {
    for (const name of [
      'JWT_ACCESS_SECRET',
      'JWT_REFRESH_SECRET',
      'DATA_ENCRYPTION_KEY',
      'PAYMENT_WEBHOOK_SECRET',
    ]) {
      const secret = String(config[name] ?? '');
      if (secret.length < MIN_SECRET_LENGTH || DEVELOPMENT_SECRET_PATTERN.test(secret)) {
        throw new Error(`${name} must be a private random value of at least 32 characters.`);
      }
    }
    if (config.JWT_ACCESS_SECRET === config.JWT_REFRESH_SECRET) {
      throw new Error('JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be different.');
    }
    if (config.COOKIE_SECURE !== 'true') {
      throw new Error('COOKIE_SECURE must be true in production.');
    }
  }

  return config;
}
