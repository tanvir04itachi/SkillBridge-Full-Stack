import { QueryFailedError } from 'typeorm';

const UNIQUE_VIOLATION = '23505';
const EXCLUSION_VIOLATION = '23P01';

/** True when a write was refused because an equivalent row already exists. */
export function isDuplicateError(error: unknown): boolean {
  if (!(error instanceof QueryFailedError)) return false;
  const code = (error.driverError as { code?: string } | undefined)?.code;
  return code === UNIQUE_VIOLATION || code === EXCLUSION_VIOLATION;
}
