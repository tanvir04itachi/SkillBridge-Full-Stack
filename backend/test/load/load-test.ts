import 'dotenv/config';
import * as bcrypt from 'bcrypt';
import { ChildProcess, spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from 'pg';

/**
 * Measures the speed targets NFR-05 to NFR-07 with 10,000 jobs and 50 users at the same time.
 * It uses its own database and its own server process: npm run test:load
 */
const DATABASE = 'skillbridge_load';
const PORT = 4999;
const USERS = 50;
const SECONDS = 10;
const CONTRACTS_PER_STUDENT = 3;
const PASSWORD = 'DemoPass!123';
const NODE_ARGS = ['-r', 'ts-node/register/transpile-only', '-r', 'tsconfig-paths/register'];
const environment = {
  ...process.env,
  NODE_ENV: 'development',
  DATABASE_NAME: DATABASE,
  PORT: String(PORT),
  MAIL_MODE: 'mock',
  AUTH_RATE_LIMIT: '100000',
  UPLOAD_DIR: join(tmpdir(), 'skillbridge-load-uploads'),
};

interface Result {
  name: string;
  limitMs: number;
  requests: number;
  p50: number;
  p95: number;
}

const results: Result[] = [];
let failures = 0;

async function call<T = { data: { id: string } }>(
  token: string,
  method: string,
  path: string,
  body?: object | FormData,
  times?: number[],
): Promise<T> {
  const startedAt = performance.now();
  const isForm = body instanceof FormData;
  const response = await fetch(`http://127.0.0.1:${PORT}/api/v1/${path}`, {
    method,
    headers: {
      authorization: `Bearer ${token}`,
      'idempotency-key': randomUUID(),
      ...(body && !isForm && { 'content-type': 'application/json' }),
    },
    body: isForm ? body : body && JSON.stringify(body),
  });
  const text = await response.text();
  times?.push(performance.now() - startedAt);
  if (!response.ok) {
    failures += 1;
    if (failures <= 5) console.error(`${method} ${path}: ${response.status} ${text}`);
  }
  return (text ? JSON.parse(text) : {}) as T;
}

function record(name: string, limitMs: number, times: number[]): void {
  const sorted = [...times].sort((a, b) => a - b);
  const at = (share: number) => Math.round(sorted[Math.floor((sorted.length - 1) * share)]);
  results.push({ name, limitMs, requests: times.length, p50: at(0.5), p95: at(0.95) });
}

/** Every user sends one request after another until the time is over. */
async function measureReads(
  name: string,
  limitMs: number,
  tokens: string[],
  paths: string[],
): Promise<void> {
  const times: number[] = [];
  const end = Date.now() + SECONDS * 1000;
  await Promise.all(
    tokens.map(async (token, user) => {
      for (let turn = user; Date.now() < end; turn += 1) {
        await call(token, 'GET', paths[turn % paths.length], undefined, times);
      }
    }),
  );
  record(name, limitMs, times);
}

async function prepareDatabase(): Promise<void> {
  const { DATABASE_HOST: host = 'localhost', DATABASE_USER: user = 'postgres' } = process.env;
  const connection = {
    host,
    user,
    port: Number(process.env.DATABASE_PORT ?? 5432),
    password: process.env.DATABASE_PASSWORD ?? '1234',
  };
  const server = new Client({ ...connection, database: 'postgres' });
  await server.connect();
  await server.query(`DROP DATABASE IF EXISTS ${DATABASE}`);
  await server.query(`CREATE DATABASE ${DATABASE}`);
  await server.end();

  const seed = spawnSync(process.execPath, [...NODE_ARGS, 'src/database/seed.ts'], {
    env: environment,
    stdio: 'inherit',
  });
  if (seed.status !== 0) throw new Error('The seed failed.');

  const db = new Client({ ...connection, database: DATABASE });
  await db.connect();
  const hash = await bcrypt.hash(PASSWORD, 4);
  for (const role of ['STUDENT', 'CLIENT']) {
    await db.query(
      `INSERT INTO users (email, password_hash, full_name, role, status, email_confirmed_at, verified_at)
       SELECT lower($1::text) || n || '@load.demo', $2, 'Load User ' || n, $1, 'ACTIVE', now(),
         CASE WHEN $1 = 'STUDENT' THEN now() END
       FROM generate_series(1, $3::int) n`,
      [role, hash, USERS],
    );
  }
  await db.query(`
    INSERT INTO student_profiles (user_id, graduation_date)
      SELECT id, '2099-12-31' FROM users WHERE email LIKE 'student%@load.demo';
    INSERT INTO student_skills (student_id, skill_id, level)
      SELECT u.id, s.id, 'INTERMEDIATE' FROM users u CROSS JOIN skills s
      WHERE u.email LIKE 'student%@load.demo' AND s.name IN ('React', 'Figma');
    INSERT INTO client_profiles (user_id, organization_name)
      SELECT id, full_name FROM users WHERE email LIKE 'client%@load.demo';
    INSERT INTO jobs (client_id, title, description, category_id, budget_min_poisha,
        budget_max_poisha, deadline_at, status, published_at,
        integrity_confirmed_at)
      SELECT (SELECT id FROM users WHERE email = 'client.two@skillbridge.demo'),
        (ARRAY['Design a poster', 'Build a website', 'Translate a story', 'Write an article',
          'Clean a data table'])[1 + n % 5] || ' for project ' || n,
        'Load test job number ' || n || ' with a normal description for a small digital task.',
        (SELECT array_agg(id ORDER BY id) FROM skill_categories)[1 + n % 4],
        50000 + (n % 50) * 1000, 200000 + (n % 90) * 1000,
        now() + make_interval(days => 5 + n % 80), 'OPEN', now() - make_interval(mins => n), now()
      FROM generate_series(1, 10000) n;
    INSERT INTO job_skills (job_id, skill_id, weight)
      SELECT j.id, (SELECT array_agg(s.id ORDER BY s.id) FROM skills s
        WHERE s.category_id = j.category_id)[1 + length(j.title) % 2], 3
      FROM jobs j WHERE j.description LIKE 'Load test job%';
    ANALYZE`);
  await db.end();
}

async function waitForServer(): Promise<void> {
  for (let attempt = 0; attempt < 120; attempt += 1) {
    const isReady = await fetch(`http://127.0.0.1:${PORT}/api/v1/health`).then(
      (response) => response.ok,
      () => false,
    );
    if (isReady) return;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error('The server did not start.');
}

async function login(email: string): Promise<string> {
  const body = { email, password: PASSWORD };
  const response = await call<{ data: { accessToken: string } }>('', 'POST', 'auth/login', body);
  return response.data.accessToken;
}

/** Brings contracts to the funding step, then measures funding and release for all users at once. */
async function measureMoney(students: string[], clients: string[]): Promise<void> {
  const { data: categories } = await call<{
    data: { id: string; skills: { id: string }[] }[];
  }>(students[0], 'GET', 'skills');
  const [category] = categories;
  const funding: number[] = [];
  const release: number[] = [];

  for (let round = 0; round < CONTRACTS_PER_STUDENT; round += 1) {
    const contracts = await Promise.all(
      students.map(async (student, index) => {
        const client = clients[index];
        const job = await call(client, 'POST', 'jobs', {
          title: `Load test contract ${round}`,
          description: 'A job that is used to measure how fast funding and release are.',
          categoryId: category.id,
          skills: [{ skillId: category.skills[0].id }],
          budgetMinPoisha: 50_000,
          budgetMaxPoisha: 200_000,
          deadlineAt: new Date(Date.now() + 20 * 86_400_000).toISOString(),
        });
        await call(client, 'POST', `jobs/${job.data.id}/publish`, {
          academicIntegrityConfirmed: true,
        });
        const bid = await call(student, 'POST', `jobs/${job.data.id}/bids`, {
          amountPoisha: 100_000,
          deliveryDays: 5,
          proposal: 'A proposal that is long enough to be accepted by the server.',
        });
        const contract = await call(client, 'POST', `jobs/${job.data.id}/award`, {
          bidId: bid.data.id,
        });
        return contract.data.id;
      }),
    );
    await Promise.all(
      contracts.map((id, index) =>
        call(
          clients[index],
          'POST',
          `contracts/${id}/escrow/fund`,
          { paymentMethod: 'MOCK_WALLET', outcome: 'SUCCESS' },
          funding,
        ),
      ),
    );
    await Promise.all(
      contracts.map((id, index) => {
        const form = new FormData();
        form.append('message', 'Here is the finished work.');
        form.append('files', new Blob(['result']), 'result.txt');
        return call(students[index], 'POST', `contracts/${id}/submissions`, form);
      }),
    );
    await Promise.all(
      contracts.map((id, index) =>
        call(clients[index], 'POST', `contracts/${id}/approve`, {}, release),
      ),
    );
  }
  record('Escrow funding (with simulated gateway)', 1000, funding);
  record('Escrow release', 1000, release);
}

async function main(): Promise<void> {
  await prepareDatabase();
  const server: ChildProcess = spawn(process.execPath, [...NODE_ARGS, 'src/main.ts'], {
    env: environment,
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  try {
    await waitForServer();
    const numbers = Array.from({ length: USERS }, (_, index) => index + 1);
    const students = await Promise.all(numbers.map((n) => login(`student${n}@load.demo`)));
    const clients = await Promise.all(numbers.map((n) => login(`client${n}@load.demo`)));

    await measureMoney(students, clients);
    await measureReads('Job search', 500, students, [
      'jobs?limit=20',
      'jobs?q=poster',
      'jobs?q=website&minBudget=100000',
      'jobs?sort=deadline&limit=50',
      'jobs?sort=budget_desc',
      'jobs?sort=match_score',
    ]);
    await measureReads('Other reads', 300, students, [
      'me',
      'wallet',
      'wallet/ledger',
      'contracts',
      'notifications',
      'conversations',
      'skills',
      'me/bids',
    ]);
  } finally {
    server.kill();
  }

  console.table(
    results.map((result) => ({ ...result, passed: result.p95 <= result.limitMs ? 'yes' : 'NO' })),
  );
  console.log(`Failed requests: ${failures}`);
  if (failures > 0 || results.some((result) => result.p95 > result.limitMs)) process.exitCode = 1;
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exit(1); // Also closes connections that a failed step left open.
});
