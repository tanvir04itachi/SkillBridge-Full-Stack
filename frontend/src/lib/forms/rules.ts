import { maxLength, minLength, string, trim } from 'zod/mini';

import type { ValidationKey } from './use-checked-form';

export const key = (name: ValidationKey): ValidationKey => name;
export const required = minLength(1, key('required'));
export const upTo = (length: number) => maxLength(length, key('tooLong'));
export const text = (...checks: Parameters<ReturnType<typeof string>['check']>) =>
  string().check(trim(), ...checks);
