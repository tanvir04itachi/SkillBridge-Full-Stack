import { AddressInfo } from 'node:net';
import { io, Socket } from 'socket.io-client';

import { Role } from '@/common/enums/role.enum';

import { createMarket, Market, Person } from './market';
import { startTestApp, TestApp } from './test-app';

describe('Messages and live updates', () => {
  let t: TestApp;
  let m: Market;
  let client: Person;
  let student: Person;
  const sockets: Socket[] = [];
  beforeAll(async () => {
    t = await startTestApp();
    m = await createMarket(t);
  }, 60000);
  beforeEach(async () => {
    client = await m.person(Role.CLIENT);
    student = await m.person(Role.STUDENT);
  });
  afterEach(() => sockets.splice(0).forEach((socket) => socket.disconnect()));
  afterAll(async () => t?.close());

  const open = (token: string): Socket => {
    const { port } = t.app.getHttpServer().address() as AddressInfo;
    const socket = io(`http://127.0.0.1:${port}/realtime`, {
      auth: { token },
      transports: ['websocket'],
      reconnection: false,
    });
    sockets.push(socket);
    return socket;
  };
  const next = <T>(socket: Socket, event: string): Promise<T> =>
    new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`No ${event}`)), 5000);
      socket.once(event, (payload: T) => {
        clearTimeout(timer);
        resolve(payload);
      });
    });
  const thread = async (bidId: string) =>
    (await m.call(client, 'get', `bids/${bidId}/conversation`).expect(200)).body.data.id as string;
  const send = (who: Person, id: string, body: string) =>
    m.call(who, 'post', `conversations/${id}/messages`, { body });

  it('hides contacts until funding and shows unread counts', async () => {
    const { bidId, contractId } = await m.awarded(client, student);
    const id = await thread(bidId);
    const hidden = await send(student, id, 'Call 01712345678 or a@b.com').expect(201);
    expect(hidden.body.data.body).not.toMatch(/0171|a@b/);
    const list = await m.call(client, 'get', 'conversations').expect(200);
    expect(list.body.data[0]).toMatchObject({ id, unreadCount: 1, contractId });
    await m.call(client, 'post', `conversations/${id}/read`).expect(204);
    expect((await m.call(client, 'get', 'conversations')).body.data[0].unreadCount).toBe(0);

    await m.fund(client, contractId, { outcome: 'SUCCESS' }).expect(200);
    const shown = await send(student, id, 'Call 01712345678').expect(201);
    expect(shown.body.data.body).toContain('01712345678');
    const messages = await m
      .call(client, 'get', `conversations/${id}/messages?limit=1`)
      .expect(200);
    expect(messages.body.data[0].id).toBe(shown.body.data.id);
    expect(messages.body.meta.hasMore).toBe(true);

    const outsider = await m.person(Role.STUDENT);
    await m.call(outsider, 'get', `conversations/${id}/messages`).expect(404);
    await send(outsider, id, 'Hello').expect(404);
  });

  it('closes a thread with its bid, and while a user is blocked', async () => {
    const jobId = await m.openJob(client);
    const bidId = await m.bid(student, jobId);
    const id = await thread(bidId);
    await m.call(client, 'post', 'me/blocks', { userId: student.id });
    await send(student, id, 'Hello').expect(409);
    await m.call(client, 'delete', `me/blocks/${student.id}`).expect(204);
    await send(student, id, 'Hello').expect(201);
    await m.call(student, 'delete', `bids/${bidId}`).expect(204);
    await send(client, id, 'Hello').expect(409);
    await m.call(client, 'get', `conversations/${id}/messages`).expect(200);
  });

  it('shares a file only with the conversation', async () => {
    const { bidId } = await m.awarded(client, student);
    const sent = await t
      .api()
      .post(`/api/v1/conversations/${await thread(bidId)}/attachments`)
      .set('Authorization', `Bearer ${student.token}`)
      .attach('files', Buffer.from('notes'), 'notes.txt')
      .expect(201);
    const { fileId } = sent.body.data.file;
    await m.call(client, 'get', `files/${fileId}`).expect(200);
    await m.call(await m.person(Role.CLIENT), 'get', `files/${fileId}`).expect(404);
  });

  it('deletes messages of bids that never won 90 days after the job closed', async () => {
    const closedThread = async (daysAgo: number) => {
      const jobId = await m.openJob(client);
      const id = await thread(await m.bid(student, jobId));
      await send(student, id, 'Is a print file needed?').expect(201);
      await m.call(client, 'post', `jobs/${jobId}/cancel`).expect(200);
      await t.db.query(
        'UPDATE jobs SET updated_at = now() - make_interval(days => $2::int) WHERE id = $1',
        [jobId, daysAgo],
      );
      return id;
    };
    const count = async (id: string): Promise<number> =>
      (await m.call(client, 'get', `conversations/${id}/messages`).expect(200)).body.data.length;
    const recent = await closedThread(89);
    const old = await closedThread(91);
    const reported = await closedThread(91);
    const { bidId } = await m.awarded(client, student);
    const awarded = await thread(bidId);
    await send(student, awarded, 'Thank you!').expect(201);

    const list = await m.call(client, 'get', `conversations/${reported}/messages`).expect(200);
    await m
      .call(client, 'post', 'reports', {
        targetType: 'MESSAGE',
        targetId: list.body.data[0].id,
        reason: 'SPAM',
      })
      .expect(201);
    await t.tick();
    expect(await Promise.all([recent, old, reported, awarded].map(count))).toEqual([1, 0, 1, 1]);

    // Once the report is decided, nothing keeps the messages any longer.
    await t.db.query("UPDATE content_reports SET status = 'DISMISSED'");
    await t.tick();
    expect(await count(reported)).toBe(0);
  });

  it('delivers live updates only to the people concerned', async () => {
    const refused = open('not-a-token');
    await expect(next<Error>(refused, 'connect_error')).resolves.toBeInstanceOf(Error);

    const { bidId, contractId } = await m.awarded(client, student);
    const id = await thread(bidId);
    const outsider = await m.person(Role.STUDENT);
    const [a, b, c] = [open(client.token), open(student.token), open(outsider.token)];
    await Promise.all([a, b, c].map((socket) => next(socket, 'connect')));
    const leaked = jest.fn();
    c.onAny(leaked);

    const message = next<{ body: string }>(a, 'message.created');
    await send(student, id, 'Hello there').expect(201);
    expect((await message).body).toBe('Hello there');

    const typing = next<{ isTyping: boolean }>(a, 'typing.changed');
    expect(await b.emitWithAck('typing', { conversationId: id, isTyping: true })).toEqual({
      ok: true,
    });
    expect(await typing).toMatchObject({ isTyping: true, userId: student.id });
    expect(await c.emitWithAck('typing', { conversationId: id, isTyping: true })).toEqual({
      ok: false,
    });

    await t.drain();
    const updated = next<{ contractId: string }>(b, 'contract.updated');
    const notified = next(b, 'notification.created');
    await m.fund(client, contractId, { outcome: 'SUCCESS' }).expect(200);
    await t.drain();
    expect((await updated).contractId).toBe(contractId);
    await notified;
    expect(leaked).not.toHaveBeenCalled();

    const closed = next(b, 'disconnect');
    await m
      .call(m.admin, 'post', `admin/users/${student.id}/suspend`, {
        reason: 'Testing a live suspension.',
      })
      .expect(204);
    await closed;
  });
});
