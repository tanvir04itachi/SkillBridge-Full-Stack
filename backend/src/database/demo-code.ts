import { totpCode } from '@/auth/totp';
import { DEMO_STAFF } from '@/database/seeds/demo-accounts';

/** Prints the current sign-in codes of the seeded staff accounts. */
const secondsLeft = 30 - (Math.floor(Date.now() / 1000) % 30);
for (const { email, totpSecret } of Object.values(DEMO_STAFF)) {
  console.log(`${email.padEnd(30)} ${totpCode(totpSecret)}`);
}
console.log(`Valid for ${secondsLeft} more seconds. Each code works once.`);
