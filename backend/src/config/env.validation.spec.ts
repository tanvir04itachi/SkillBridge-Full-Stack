import { validateEnvironment } from '@/config/env.validation';

describe('Environment validation', () => {
  const production = {
    NODE_ENV: 'production',
    COOKIE_SECURE: 'true',
    JWT_ACCESS_SECRET: 'a8f3K2m9Qx7Zp4Rt6Wv1Yb5Nc0Hj3Lg8',
    JWT_REFRESH_SECRET: 'q7Tz5Rb1Xn8Mk4Vc2Js6Pf9Wd3Hg0Ly7',
    DATA_ENCRYPTION_KEY: 'u5Bd9Kf2Tz7Mq4Xc8Vn1Ws6Jp3Hg0Ry5',
    PAYMENT_WEBHOOK_SECRET: 'e4Nc8Rt1Yk6Wb3Zp9Qm5Xf2Hs7Dv0Lj4',
  };

  it('accepts development defaults', () => expect(() => validateEnvironment({})).not.toThrow());
  it('accepts strong production settings', () =>
    expect(() => validateEnvironment(production)).not.toThrow());

  it.each([
    [{ PORT: 'abc' }, 'PORT'],
    [{ MAIL_MODE: 'gmail' }, 'MAIL_MODE'],
    [{ ...production, JWT_ACCESS_SECRET: undefined }, 'JWT_ACCESS_SECRET'],
    [{ ...production, JWT_REFRESH_SECRET: production.JWT_ACCESS_SECRET }, 'different'],
    [{ ...production, COOKIE_SECURE: 'false' }, 'COOKIE_SECURE'],
  ])('refuses %j', (config, message) => expect(() => validateEnvironment(config)).toThrow(message));
});
