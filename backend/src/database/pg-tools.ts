import 'dotenv/config';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

export const database = {
  host: process.env.DATABASE_HOST ?? 'localhost',
  port: Number(process.env.DATABASE_PORT ?? 5432),
  user: process.env.DATABASE_USER ?? 'postgres',
  password: process.env.DATABASE_PASSWORD ?? '1234',
  name: process.env.DATABASE_NAME ?? 'skillbridge',
};

/** Runs a PostgreSQL program. Set PG_BIN when its folder is not in PATH. */
export function runPgTool(tool: 'pg_dump' | 'pg_restore', args: string[]): void {
  const program = process.env.PG_BIN ? join(process.env.PG_BIN, tool) : tool;
  const connection = ['-h', database.host, '-p', String(database.port), '-U', database.user];
  const result = spawnSync(program, [...connection, ...args], {
    stdio: 'inherit',
    // Not a command-line argument, because other users of the computer could read it there.
    env: { ...process.env, PGPASSWORD: database.password },
  });
  if (result.error) {
    throw new Error(`Could not start ${tool}. Set PG_BIN to the "bin" folder of PostgreSQL.`);
  }
  if (result.status !== 0) throw new Error(`${tool} failed.`);
}
