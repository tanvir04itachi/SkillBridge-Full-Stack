import { Role } from '@/common/enums/role.enum';

import { createMarket, LONG, Market, Person } from './market';
import { startTestApp, TestApp } from './test-app';

describe('Reviews, disputes, moderation and accounts', () => {
  let t: TestApp;
  let m: Market;
  let client: Person;
  let student: Person;
  beforeAll(async () => {
    t = await startTestApp();
    m = await createMarket(t);
  }, 60000);
  beforeEach(async () => {
    client = await m.person(Role.CLIENT);
    student = await m.person(Role.STUDENT);
  });
  afterEach(async () => m.expectBalanced());
  afterAll(async () => t?.close());

  const raise = (who: Person, contractId: string) =>
    m.call(who, 'post', `contracts/${contractId}/disputes`, { reason: 'OTHER', statement: LONG });
  const resolve = (id: string, body: object) =>
    m.call(m.admin, 'post', `admin/disputes/${id}/resolve`, {
      rationale: 'The submitted work covers most of the scope.',
      ...body,
    });

  it('hides reviews until both are written, then updates the rating', async () => {
    const { contractId } = await m.completed(client, student);
    const path = `contracts/${contractId}/reviews`;
    const review = (who: Person, rating: number) =>
      m.call(who, 'post', path, { rating, comment: 'Good work.' });
    await review(client, 6).expect(400);
    const mine = await review(client, 4).expect(201);
    await review(client, 5).expect(409);
    expect((await m.call(student, 'get', path).expect(200)).body.data).toEqual([]);
    await review(student, 5).expect(201);
    expect((await m.call(null, 'get', path).expect(200)).body.data).toHaveLength(2);
    const rating = async () =>
      (await m.call(null, 'get', `students/${student.id}`).expect(200)).body.data.ratingAverage;
    expect(await rating()).toBe(4);
    const respond = (who: Person) =>
      m.call(who, 'post', `reviews/${mine.body.data.id}/response`, {
        response: 'Thank you very much.',
      });
    await respond(client).expect(404);
    await respond(student).expect(204);
    await respond(student).expect(409);

    const report = await m
      .call(student, 'post', 'reports', {
        targetType: 'REVIEW',
        targetId: mine.body.data.id,
        reason: 'OTHER',
      })
      .expect(201);
    await m.call(m.admin, 'post', `admin/reports/${report.body.data.id}/hide`).expect(204);
    expect(await rating()).toBe(0);
    await m
      .call(m.admin, 'post', `admin/reports/${report.body.data.id}/resolve`, {
        decision: 'DISMISSED',
        reason: 'The review is fair.',
      })
      .expect(204);
    expect(await rating()).toBe(4);
  });

  it('publishes a single review after 14 days', async () => {
    const { contractId } = await m.completed(client, student);
    await m.call(client, 'post', `contracts/${contractId}/reviews`, { rating: 3 }).expect(201);
    await t.db.query("UPDATE contracts SET ended_at = now() - interval '15 days' WHERE id = $1", [
      contractId,
    ]);
    await m.call(student, 'post', `contracts/${contractId}/reviews`, { rating: 1 }).expect(400);
    await t.tick();
    expect(
      (await m.call(null, 'get', `contracts/${contractId}/reviews`).expect(200)).body.data,
    ).toHaveLength(1);
  });

  it('holds the money during a dispute and splits it as decided', async () => {
    const { contractId } = await m.funded(client, student);
    await m
      .call(client, 'post', `contracts/${contractId}/disputes`, {
        reason: 'OTHER',
        statement: 'short',
      })
      .expect(400);
    const dispute = (await raise(client, contractId).expect(201)).body.data;
    await raise(student, contractId).expect(409);
    await m.submit(student, contractId).expect(409);
    await m
      .call(student, 'post', `contracts/${contractId}/withdraw`, { confirm: true })
      .expect(409);
    await m.call(await m.person(Role.CLIENT), 'get', `disputes/${dispute.id}`).expect(404);
    await resolve(dispute.id, { outcome: 'REFUND_FULL' }).expect(409);

    const reply = await t
      .api()
      .post(`/api/v1/disputes/${dispute.id}/messages`)
      .set('Authorization', `Bearer ${student.token}`)
      .field('body', 'I delivered what was agreed.')
      .attach('files', Buffer.from('evidence text'), 'proof.txt')
      .expect(201);
    expect(reply.body.data).toMatchObject({ status: 'AWAITING_DECISION' });
    const { file } = reply.body.data.messages.at(-1);
    await m.call(client, 'get', `files/${file.fileId}`).expect(200);

    await m.call(client, 'post', `admin/disputes/${dispute.id}/resolve`, {}).expect(403);
    await resolve(dispute.id, {
      outcome: 'SPLIT',
      releasedAmountPoisha: 60_000,
      refundedAmountPoisha: 30_000,
      workOwner: 'CLIENT',
    }).expect(400);
    await resolve(dispute.id, {
      outcome: 'SPLIT',
      releasedAmountPoisha: 60_000,
      refundedAmountPoisha: 40_000,
      workOwner: 'CLIENT',
    }).expect(200);
    await resolve(dispute.id, { outcome: 'REFUND_FULL' }).expect(409);
    expect(await m.status(client, contractId)).toBe('PART_REFUNDED');
    expect(await m.wallet(student)).toMatchObject({ availablePoisha: 54_000 });
    expect(await m.wallet(client)).toMatchObject({ availablePoisha: 40_000, lockedPoisha: 0 });
    expect(await m.notices(student)).toContain('dispute.resolved');
  });

  it('opens a case for decision after the response time and escalates old cases', async () => {
    const { contractId } = await m.funded(client, student);
    const { id } = (await raise(client, contractId).expect(201)).body.data;
    await t.db.query(
      "UPDATE disputes SET response_due_at = now(), created_at = now() - interval '8 days' WHERE id = $1",
      [id],
    );
    await t.tick();
    const desk = await m.call(m.admin, 'get', 'admin/disputes').expect(200);
    expect(desk.body.data.find((item: { id: string }) => item.id === id)).toMatchObject({
      status: 'AWAITING_DECISION',
      isOverdue: true,
    });
    expect(await m.notices(m.admin)).toEqual(
      expect.arrayContaining(['dispute.ready', 'dispute.escalated']),
    );
    await resolve(id, { outcome: 'RELEASE_FULL' }).expect(200);
    expect(await m.wallet(student)).toMatchObject({ availablePoisha: 90_000 });
  });

  it('suspends a user, protects the money and restores the account', async () => {
    const moderator = await m.person(Role.MODERATOR);
    const live = await m.funded(client, student);
    const unfunded = await m.awarded(client, student);
    const jobId = await m.openJob(client);
    const reason = 'Repeated reports of fraud.';
    await m.call(moderator, 'post', `admin/users/${m.admin.id}/suspend`, { reason }).expect(403);
    await m.call(student, 'post', `admin/users/${client.id}/suspend`, { reason }).expect(403);
    await m.call(moderator, 'post', `admin/users/${client.id}/suspend`, { reason }).expect(204);
    await m.call(client, 'get', 'me').expect(401);
    await t
      .api()
      .post('/api/v1/auth/login')
      .send({ email: client.email, password: 'DemoPass!123' })
      .expect((r) => expect(r.status).toBeGreaterThanOrEqual(401));
    expect(await m.status(student, live.contractId)).toBe('DISPUTED');
    expect(await m.status(student, unfunded.contractId)).toBe('CANCELLED');
    const found = await m.call(null, 'get', 'jobs?limit=100').expect(200);
    expect(found.body.data.map((job: { id: string }) => job.id)).not.toContain(jobId);

    await m
      .call(moderator, 'post', `admin/users/${client.id}/reinstate`, {
        reason: 'The appeal was accepted.',
      })
      .expect(204);
    client.token = await t.tokenFor(client.email);
    await m.call(client, 'get', 'me').expect(200);
    const details = await m.call(moderator, 'get', `admin/users/${client.id}`).expect(200);
    expect(details.body.data.history.map((item: { action: string }) => item.action)).toEqual(
      expect.arrayContaining(['USER_SUSPENDED', 'USER_REINSTATED']),
    );
  });

  it('removes reported content and warns its owner', async () => {
    const jobId = await m.openJob(client);
    await m.call(client, 'post', `jobs/${jobId}/reports`, { reason: 'SPAM' }).expect(400);
    const send = () =>
      m.call(student, 'post', `jobs/${jobId}/reports`, { reason: 'ACADEMIC_MISCONDUCT' });
    const { id } = (await send().expect(201)).body.data;
    await send().expect(409);
    await m
      .call(m.admin, 'post', `admin/reports/${id}/resolve`, {
        decision: 'UPHELD',
        action: 'WARN',
        reason: 'This is graded coursework.',
      })
      .expect(204);
    await m.call(null, 'get', `jobs/${jobId}`).expect(404);
    expect(await m.notices(client)).toEqual(
      expect.arrayContaining(['content.removed', 'account.warned']),
    );
    expect(await t.lastMail(client.email, 'account.warned')).toContain('graded coursework');
  });

  it('deletes only settled accounts and anonymises them after 90 days', async () => {
    const { contractId } = await m.funded(client, student);
    const refused = await m.call(client, 'delete', 'me').expect(409);
    expect(refused.body.errors.map((error: { field: string }) => error.field)).toEqual(
      expect.arrayContaining(['contract', 'wallet']),
    );
    await m.submit(student, contractId).expect(201);
    await m.call(client, 'post', `contracts/${contractId}/approve`, {}).expect(200);
    const jobId = await m.openJob(client);
    await m.call(client, 'delete', 'me').expect(204);
    await m.call(client, 'get', 'me').expect(401);
    await m
      .call(null, 'get', `clients/${client.id}`)
      .expect((r) => expect(r.status).toBeGreaterThanOrEqual(401));
    const [job] = await t.db.query('SELECT status FROM jobs WHERE id = $1', [jobId]);
    expect(job.status).toBe('CANCELLED');

    await t.db.query("UPDATE users SET deleted_at = now() - interval '91 days' WHERE id = $1", [
      client.id,
    ]);
    await t.tick();
    const [user] = await t.db.query(
      'SELECT email, full_name, anonymised_at FROM users WHERE id = $1',
      [client.id],
    );
    expect(user).toMatchObject({
      full_name: 'Deleted user',
      email: `${client.id.toLowerCase()}@deleted.invalid`,
    });
    expect(user.anonymised_at).not.toBeNull();
    expect(await m.status(student, contractId)).toBe('COMPLETED');
  });
});
