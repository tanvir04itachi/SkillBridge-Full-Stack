import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

import { database, runPgTool } from '@/database/pg-tools';

/** Writes a full dump to the backups folder (DR-01): npm run db:backup */
const directory = resolve('backups');
mkdirSync(directory, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const file = resolve(directory, `${database.name}_${stamp}.dump`);
runPgTool('pg_dump', ['--format=custom', '--no-owner', `--file=${file}`, database.name]);
console.log(`Backup written to ${file}`);
