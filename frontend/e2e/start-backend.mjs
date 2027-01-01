import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** Creates a fresh demo database for the browser tests, then starts the backend on it. */
const DATABASE = 'skillbridge_browser_e2e';
const backend = join(import.meta.dirname, '../../backend');
const require = createRequire(join(backend, 'package.json'));
require('dotenv').config({ path: join(backend, '.env'), quiet: true });
const { Client } = require('pg');

const client = new Client({
  host: process.env.DATABASE_HOST ?? 'localhost',
  port: Number(process.env.DATABASE_PORT ?? 5432),
  user: process.env.DATABASE_USER ?? 'postgres',
  password: process.env.DATABASE_PASSWORD ?? '1234',
  database: 'postgres',
});
await client.connect();
await client.query(`DROP DATABASE IF EXISTS ${DATABASE} WITH (FORCE)`);
await client.query(`CREATE DATABASE ${DATABASE}`);
await client.end();

const options = {
  cwd: backend,
  stdio: 'inherit',
  env: {
    ...process.env,
    DATABASE_NAME: DATABASE,
    MAIL_MODE: 'mock',
    AUTH_RATE_LIMIT: '1000',
    UPLOAD_DIR: join(tmpdir(), 'skillbridge-browser-uploads'),
  },
};
const args = ['-r', 'ts-node/register/transpile-only', '-r', 'tsconfig-paths/register'];
if (spawnSync(process.execPath, [...args, 'src/database/seed.ts'], options).status !== 0) {
  throw new Error('The demo data could not be created.');
}
const server = spawn(process.execPath, [...args, 'src/main.ts'], options);
server.on('exit', (code) => process.exit(code ?? 0));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.kill());
