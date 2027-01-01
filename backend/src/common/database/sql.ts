import { NotFoundException } from '@nestjs/common';
import { EntityManager, EntityTarget, FindOptionsWhere, ObjectLiteral } from 'typeorm';

import {
  CursorPage,
  CursorPageQueryDto,
  decodeCursor,
  toCursorPage,
} from '@/common/pagination/cursor-page';

interface Queryable {
  query(text: string, parameters?: unknown[]): Promise<unknown>;
}

/** Collects bound values, so SQL text only ever contains placeholders and never user input. */
export class SqlParams {
  readonly values: unknown[] = [];

  add(value: unknown): string {
    this.values.push(value);
    return `$${this.values.length}`;
  }
}

/** Runs a parameterised query and returns its rows with camelCase names. */
export async function sql<T>(
  runner: Queryable,
  text: string,
  parameters: unknown[] = [],
): Promise<T[]> {
  const result = (await runner.query(text, parameters)) as unknown[];
  // TypeORM returns [rows, count] for UPDATE and DELETE.
  const rows = (Array.isArray(result[0]) ? result[0] : result) as Array<Record<string, unknown>>;
  return rows.map(
    (row) =>
      Object.fromEntries(
        Object.entries(row).map(([key, value]) => [
          key.replace(/_([a-z0-9])/g, (_match, letter: string) => letter.toUpperCase()),
          value,
        ]),
      ) as T,
  );
}

export async function sqlOne<T>(
  runner: Queryable,
  text: string,
  parameters: unknown[] = [],
): Promise<T | null> {
  return (await sql<T>(runner, text, parameters))[0] ?? null;
}

export interface SqlPageQuery {
  fields: string;
  from: string;
  where: string[];
  params: SqlParams;
  /** Column that orders the page, with `id` as the tie-breaker. */
  at: string;
  id: string;
  order?: 'ASC' | 'DESC';
}

/** Runs a cursor-paginated query. The SQL parts are fixed text written by the calling service. */
export async function sqlPage<T>(
  runner: Queryable,
  { fields, from, where, params, at, id, order = 'DESC' }: SqlPageQuery,
  { cursor, limit }: CursorPageQueryDto,
): Promise<CursorPage<T>> {
  const conditions = [...where];
  if (cursor) {
    const position = decodeCursor(cursor);
    const comparison = order === 'DESC' ? '<' : '>';
    conditions.push(
      `(${at}, ${id}) ${comparison} (${params.add(position.at)}, ${params.add(position.id)})`,
    );
  }
  const rows = await sql<{ pageAt: Date; pageId: string }>(
    runner,
    `SELECT ${fields}, ${at} AS page_at, ${id} AS page_id
     FROM ${from}
     ${conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : ''}
     ORDER BY ${at} ${order}, ${id} ${order}
     LIMIT ${params.add(limit + 1)}`,
    params.values,
  );
  const page = toCursorPage(rows, limit, (row) => ({ at: row.pageAt, id: row.pageId }));
  return {
    ...page,
    data: page.data.map(({ pageAt: _at, pageId: _id, ...row }) => row as T),
  };
}

/** Loads one row and locks it until the transaction ends. */
export async function lockRow<T extends ObjectLiteral>(
  manager: EntityManager,
  entity: EntityTarget<T>,
  where: FindOptionsWhere<T>,
  label: string,
): Promise<T> {
  const row = await manager.getRepository(entity).findOne({
    where,
    lock: { mode: 'pessimistic_write' },
  });
  if (!row) throw new NotFoundException(`${label} not found.`);
  return row;
}
