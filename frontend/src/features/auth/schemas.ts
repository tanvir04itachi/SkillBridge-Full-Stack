// Loaded by use-auth-form.ts when a form is sent, so that the pages open faster (NFR-09).
import {
  boolean,
  enum as oneOf,
  maxLength,
  minLength,
  object,
  type output,
  refine,
  regex,
  string,
  trim,
} from 'zod/mini';

/** Messages are keys of "validation" in the locale files. */
export type ValidationKey =
  | 'required'
  | 'email'
  | 'passwordLength'
  | 'passwordLong'
  | 'passwordClasses'
  | 'tooShort'
  | 'tooLong'
  | 'accept';

const key = (name: ValidationKey): ValidationKey => name;
const required = minLength(1, key('required'));
const upTo = (length: number) => maxLength(length, key('tooLong'));
const text = (...checks: Parameters<ReturnType<typeof string>['check']>) =>
  string().check(trim(), ...checks);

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

const loginSchema = object({
  email,
  password: string().check(required, upTo(128)),
  twoFactorCode: text(upTo(20)),
});

const registerSchema = object({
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

/** One entry for each form. */
export const schemas = {
  login: loginSchema,
  register: registerSchema,
  email: object({ email }),
  reset: object({ password: newPassword }),
};

export type FormValues = { [Name in keyof typeof schemas]: output<(typeof schemas)[Name]> };
