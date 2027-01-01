import { DocumentBuilder, OpenAPIObject, SwaggerModule } from '@nestjs/swagger';
import { io, Socket } from 'socket.io-client';

import { Role } from '@/common/enums/role.enum';

import { createMarket, LONG, Market, Person } from './market';
import { startTestApp, TestApp } from './test-app';

/** Everything a visitor may open without signing in. Any other endpoint must answer 401. */
const PUBLIC = [
  'GET /health',
  'GET /health/readiness',
  'GET /universities',
  'GET /skills',
  'GET /jobs',
  'GET /jobs/{jobId}',
  'GET /students/{studentId}',
  'GET /clients/{clientId}',
  'GET /contracts/{contractId}/reviews',
  'POST /auth/register',
  'POST /auth/login',
  'POST /auth/refresh',
  'POST /auth/logout',
  'POST /auth/confirm-email',
  'POST /auth/resend-confirmation',
  'POST /auth/forgot-password',
  'POST /auth/reset-password',
  'POST /payments/webhooks/mock-gateway',
];

describe('Access control and bounded work', () => {
  let t: TestApp;
  let m: Market;
  let client: Person;
  let student: Person;
  let stranger: Person;
  let otherClient: Person;
  let routes: { name: string; method: 'get'; path: string }[];

  beforeAll(async () => {
    t = await startTestApp();
    m = await createMarket(t);
    client = await m.person(Role.CLIENT);
    otherClient = await m.person(Role.CLIENT);
    student = await m.person(Role.STUDENT);
    stranger = await m.person(Role.STUDENT);
    const document: OpenAPIObject = SwaggerModule.createDocument(
      t.app,
      new DocumentBuilder().build(),
    );
    routes = Object.entries(document.paths).flatMap(([path, item]) =>
      Object.keys(item)
        .filter((method) => ['get', 'post', 'patch', 'put', 'delete'].includes(method))
        .map((method) => ({
          name: `${method.toUpperCase()} ${path.replace('/api/v1', '')}`,
          method: method as 'get',
          path: path.replace(/\{\w+\}/g, 'XXX-01'),
        })),
    );
  });
  afterAll(() => t.close());

  it('asks for a login on every endpoint that is not public', async () => {
    expect(routes.length).toBeGreaterThan(100);
    const open: string[] = [];
    for (const { name, method, path } of routes) {
      const { status } = await t.api()[method](path);
      if (status !== 401) open.push(name);
    }
    expect(open.filter((name) => !PUBLIC.includes(name))).toEqual([]);
  });

  it('keeps every staff endpoint closed for students and clients', async () => {
    const staffRoutes = routes.filter(({ name }) => /^\w+ \/(admin|dev)\//.test(name));
    expect(staffRoutes.length).toBeGreaterThan(20);
    const open: string[] = [];
    for (const { name, method, path } of staffRoutes) {
      for (const { token } of [student, client]) {
        const { status } = await t.api()[method](path).set('Authorization', `Bearer ${token}`);
        if (status !== 403) open.push(`${name}: ${status}`);
      }
    }
    expect(open).toEqual([]);
  });

  it('hides the private data of a contract from everyone else', async () => {
    const { jobId, bidId, contractId } = await m.funded(client, student);
    await m.submit(student, contractId).expect(201);
    const dispute = await m
      .call(client, 'post', `contracts/${contractId}/disputes`, {
        reason: 'OTHER',
        statement: LONG,
      })
      .expect(201);
    const conversation = await m.call(client, 'get', `bids/${bidId}/conversation`).expect(200);
    const [file] = await t.db.query('SELECT id FROM files ORDER BY created_at DESC LIMIT 1');

    const paths = [
      `jobs/${jobId}/bids`,
      `bids/${bidId}`,
      `bids/${bidId}/conversation`,
      `contracts/${contractId}`,
      `contracts/${contractId}/escrow`,
      `contracts/${contractId}/submissions`,
      `conversations/${conversation.body.data.id}/messages`,
      `disputes/${dispute.body.data.id}`,
      `files/${file.id}`,
    ];
    const leaks: string[] = [];
    for (const path of paths) {
      await m.call(client, 'get', path).expect(200);
      for (const person of [stranger, otherClient]) {
        const { status } = await m.call(person, 'get', path);
        if (![403, 404].includes(status)) leaks.push(`${person.role} ${path}: ${status}`);
      }
    }
    expect(leaks).toEqual([]);
  });

  it('uses the same number of queries for short and long lists', async () => {
    const reader = await m.person(Role.STUDENT);
    const count = async (path: string): Promise<number> => {
      const runner = Object.getPrototypeOf(t.db.createQueryRunner());
      const spy = jest.spyOn(runner, 'query');
      await m.call(reader, 'get', path).expect(200);
      const calls = spy.mock.calls.length;
      spy.mockRestore();
      return calls;
    };
    const paths = ['jobs', 'me/bids', 'conversations', 'notifications', 'me/recommended-jobs'];
    await m.bid(reader, await m.openJob(client));
    const before = [];
    for (const path of paths) before.push(await count(path));
    for (let index = 0; index < 4; index += 1) await m.bid(reader, await m.openJob(client));
    const after = [];
    for (const path of paths) after.push(await count(path));

    expect(after).toEqual(before);
    expect(Math.max(...before)).toBeGreaterThan(0);
    expect(Math.max(...before)).toBeLessThan(15);
  });

  it('delivers a live message within 500 ms', async () => {
    const { bidId } = await m.awarded(otherClient, stranger);
    const { id } = (await m.call(stranger, 'get', `bids/${bidId}/conversation`)).body.data;
    const { port } = t.app.getHttpServer().address();
    const socket: Socket = io(`http://127.0.0.1:${port}/realtime`, {
      transports: ['websocket'],
      auth: { token: otherClient.token },
    });
    try {
      await new Promise<void>((resolve, reject) => {
        socket.once('connect', resolve);
        socket.once('connect_error', reject);
      });
      const received = new Promise<number>((resolve) => {
        socket.once('message.created', () => resolve(performance.now()));
      });
      const sentAt = performance.now();
      await m.call(stranger, 'post', `conversations/${id}/messages`, { body: 'Hello' }).expect(201);
      expect((await received) - sentAt).toBeLessThan(500);
    } finally {
      socket.disconnect();
    }
  });
});
