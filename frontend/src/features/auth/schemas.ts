// Loaded when a form is sent, see use-checked-form.ts.
import { boolean, enum as oneOf, minLength, object, refine, regex, string } from 'zod/mini';

import { key, required, text, upTo } from '@/lib/forms/rules';

/** Only catches typing mistakes. The confirmation message proves that the address works. */
const EMAIL = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;
const email = text(required, regex(EMAIL, key('email')), upTo(320));

const KINDS = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9\s]/];
/** The same rules as in the backend, which also refuses common passwords (FR-01.2, FR-01.3). */
const newPassword = string().check(
  minLength(10, key('passwordLength')),
  refine((value) => new TextEncoder().encode(value).length <= 72, key('passwordLong')),
  refine((value) => KINDS.filter((kind) => kind.test(value)).length >= 3, key('passwordClasses')),
);

export const loginSchema = object({
  email,
  password: string().check(required, upTo(128)),
  twoFactorCode: text(upTo(20)),
});

export const registerSchema = object({
  role: oneOf(['STUDENT', 'CLIENT']),
  fullName: text(required, minLength(2, key('tooShort')), upTo(160)),
  organizationName: text(upTo(200)),
  email,
  password: newPassword,
  acceptedPolicies: boolean().check(refine(Boolean, key('accept'))),
}).check(
  refine((value) => value.role === 'STUDENT' || value.organizationName.length >= 2, {
    path: ['organizationName'],
    error: key('tooShort'),
    // Also checked while other fields are still wrong, so all mistakes show at once.
    when: () => true,
  }),
);
export const emailSchema = object({ email });
export const resetSchema = object({ password: newPassword });
