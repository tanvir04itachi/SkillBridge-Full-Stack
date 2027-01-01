import { existsSync } from 'node:fs';
import { Client, escapeIdentifier } from 'pg';

import { database, runPgTool } from '@/database/pg-tools';

/**
 * Restores a dump and applies newer migrations (DR-02): npm run db:restore -- backups/file.dump
 * The dump is restored beside the current database first. The current one is renamed, not deleted.
 */
async function restore(file: string | undefined): Promise<void> {
  if (!file || !existsSync(file)) {
    throw new Error('Name an existing dump file: npm run db:restore -- backups/<file>.dump');
  }
  const name = database.name;
  const fresh = `${name}_restoring`;
  const previous = `${name}_before_${Math.floor(Date.now() / 1000)}`;
  const client = new Client({ ...database, database: 'postgres' });
  await client.connect();
  try {
    const exists = async (wanted: string) =>
      (await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [wanted])).rowCount === 1;

    await client.query(`DROP DATABASE IF EXISTS ${escapeIdentifier(fresh)}`);
    await client.query(`CREATE DATABASE ${escapeIdentifier(fresh)}`);
    runPgTool('pg_restore', ['--no-owner', '--exit-on-error', `--dbname=${fresh}`, file]);

    const hadPrevious = await exists(name);
    if (hadPrevious) await rename(client, name, previous);
    await rename(client, fresh, name);
    if (hadPrevious) console.log(`The former database is kept as "${previous}".`);
  } finally {
    await client.end();
  }

  const { default: dataSource } = await import('@/database/data-source');
  await dataSource.initialize();
  try {
    const applied = await dataSource.runMigrations();
    console.log(`Database "${name}" restored. Newer migrations applied: ${applied.length}.`);
  } finally {
    await dataSource.destroy();
  }
}

async function rename(client: Client, from: string, to: string): Promise<void> {
  try {
    await client.query(
      `ALTER DATABASE ${escapeIdentifier(from)} RENAME TO ${escapeIdentifier(to)}`,
    );
  } catch (error) {
    throw new Error(
      `Could not rename "${from}". Stop the backend first, then try again. ${(error as Error).message}`,
    );
  }
}

void restore(process.argv[2]).catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
