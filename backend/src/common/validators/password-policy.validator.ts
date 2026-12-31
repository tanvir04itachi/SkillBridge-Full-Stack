import { registerDecorator, ValidationOptions } from 'class-validator';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const MIN_CHARACTERS = 10;
/** bcrypt ignores everything after 72 bytes, so longer passwords would be silently shortened. */
const MAX_BYTES = 72;
const CHARACTER_CLASSES = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9\s]/];

let commonPasswords: Set<string> | undefined;

function isCommonPassword(password: string): boolean {
  commonPasswords ??= new Set(
    readFileSync(join(__dirname, '../../auth/data/common-passwords.txt'), 'utf8')
      .split(/\r?\n/)
      .filter(Boolean)
      .map((entry) => entry.toLowerCase()),
  );
  const candidate = password.toLowerCase();
  // "Password123!" is only a common word with padding, so the word itself is checked as well.
  const word = candidate.replace(/^[^a-z]+|[^a-z]+$/g, '');
  return commonPasswords.has(candidate) || commonPasswords.has(word);
}

/** Returns the reason a password is not acceptable, or null when it meets FR-01.2 and FR-01.3. */
export function findPasswordProblem(password: unknown): string | null {
  if (typeof password !== 'string' || password.length < MIN_CHARACTERS) {
    return `Password must have at least ${MIN_CHARACTERS} characters.`;
  }
  if (Buffer.byteLength(password, 'utf8') > MAX_BYTES) {
    return `Password must not be longer than ${MAX_BYTES} bytes.`;
  }
  if (CHARACTER_CLASSES.filter((pattern) => pattern.test(password)).length < 3) {
    return 'Password must contain at least three of: lowercase letter, uppercase letter, digit, symbol.';
  }
  if (isCommonPassword(password)) {
    return 'This password is too common. Choose a less predictable one.';
  }
  return null;
}

export function MeetsPasswordPolicy(options?: ValidationOptions): PropertyDecorator {
  return (target, propertyName) => {
    registerDecorator({
      name: 'meetsPasswordPolicy',
      target: target.constructor,
      propertyName: String(propertyName),
      options,
      validator: {
        validate: (value: unknown) => findPasswordProblem(value) === null,
        defaultMessage: (args) => findPasswordProblem(args?.value) ?? 'Password is not acceptable.',
      },
    });
  };
}
