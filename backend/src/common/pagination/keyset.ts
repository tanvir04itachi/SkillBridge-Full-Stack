import { BadRequestException } from '@nestjs/common';

/** Position in a list ordered by a number and then by ID, used for scores, budgets and dates. */
export interface Keyset {
  sort: string;
  value: number;
  id: string;
}

export function encodeKeyset(position: Keyset): string {
  return Buffer.from(JSON.stringify([position.sort, position.value, position.id])).toString(
    'base64url',
  );
}

export function decodeKeyset(cursor: string, sort: string): Keyset {
  try {
    const parsed = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')) as unknown[];
    const [cursorSort, value, id] = parsed;
    if (
      cursorSort === sort &&
      typeof value === 'number' &&
      Number.isFinite(value) &&
      typeof id === 'string' &&
      /^[A-Z]{3}-\d+$/.test(id)
    ) {
      return { sort, value, id };
    }
  } catch {
    // Reported below with the same message as any other bad cursor.
  }
  throw new BadRequestException('The cursor is invalid. Start again without a cursor.');
}
