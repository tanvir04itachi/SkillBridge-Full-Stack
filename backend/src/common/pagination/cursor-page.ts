import { BadRequestException } from '@nestjs/common';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class CursorPageQueryDto {
  @ApiPropertyOptional({ description: 'Opaque value taken from meta.nextCursor.' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  cursor?: string;

  @ApiPropertyOptional({ example: 20, minimum: 1, maximum: 100, default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit: number = 20;
}

export interface CursorPosition {
  at: Date;
  id: string;
}

export interface CursorPage<T> {
  data: T[];
  meta: { nextCursor: string | null; hasMore: boolean };
}

export function decodeCursor(cursor: string): CursorPosition {
  const [at, id, ...rest] = Buffer.from(cursor, 'base64url').toString('utf8').split('|');
  const date = new Date(at ?? '');
  if (rest.length > 0 || !id || !/^[A-Z]{3}-\d+$/.test(id) || Number.isNaN(date.getTime())) {
    throw new BadRequestException('The cursor is invalid. Start again without a cursor.');
  }
  return { at: date, id };
}

/** Builds a page from a query that fetched one row more than the requested limit. */
export function toCursorPage<T>(
  rows: T[],
  limit: number,
  position: (row: T) => CursorPosition,
): CursorPage<T> {
  const hasMore = rows.length > limit;
  const data = rows.slice(0, limit);
  const last = data[data.length - 1];
  const nextCursor =
    hasMore && last
      ? Buffer.from(`${position(last).at.toISOString()}|${position(last).id}`).toString('base64url')
      : null;
  return { data, meta: { nextCursor, hasMore } };
}
