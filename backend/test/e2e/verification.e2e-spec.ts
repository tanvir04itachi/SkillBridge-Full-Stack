import { readdir } from 'node:fs/promises';

import { Response } from 'supertest';

import { Role } from '@/common/enums/role.enum';
import { UserStatus } from '@/common/enums/user-status.enum';
import { DocumentRetentionService } from '@/verification/document-retention.service';

import { PNG, startTestApp, TestApp } from './test-app';

describe('Student verification', () => {
  let t: TestApp;
  let staff: string;
  beforeAll(async () => {
    t = await startTestApp();
    await t.addUser(Role.MODERATOR, UserStatus.ACTIVE, 'mod@test.demo');
    staff = await t.tokenFor('mod@test.demo');
  }, 60000);
  afterAll(async () => t?.close());

  const mine = '/api/v1/me/verification-requests';
  const queue = '/api/v1/admin/verification-requests';
  const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

  const newStudent = async (name: string) => {
    const user = await t.addUser(Role.STUDENT, UserStatus.PENDING_VERIFICATION, `${name}@uni.demo`);
    return { user, token: await t.tokenFor(user.email) };
  };
  const submit = (
    token: string,
    studentIdNumber: string,
    { path = mine, date = '2999-12-31', file = PNG, name = 'id.png', university = 'UNI-01' } = {},
  ) =>
    t
      .api()
      .post(path)
      .set(bearer(token))
      .field('universityId', university)
      .field('studentIdNumber', studentIdNumber)
      .field('graduationDate', date)
      .attach('document', file, name);
  const decide = (id: string, action: 'approve' | 'reject', body = {}) =>
    t.api().post(`${queue}/${id}/${action}`).set(bearer(staff)).send(body);

  it('goes from submission to approval, with document access audited', async () => {
    const { user, token } = await newStudent('happy');
    const created = await submit(token, 'DEMO-1').expect(201);
    const { id } = created.body.data;
    expect(created.body.data).toMatchObject({
      status: 'PENDING',
      domainMatch: true,
      graduationDate: '2999-12-31',
    });

    const list = await t.api().get(queue).set(bearer(staff)).expect(200);
    expect(list.body.data[0]).toMatchObject({ id, hasDocument: true });
    expect(JSON.stringify(list.body)).not.toMatch(/hash|token|storageKey/i);

    const document = await t.api().get(`${queue}/${id}/document`).set(bearer(staff)).expect(200);
    expect(document.headers['content-type']).toBe('image/png');
    expect(document.headers['cache-control']).toBe('no-store');
    expect(Buffer.compare(document.body as Buffer, PNG)).toBe(0);

    await decide(id, 'approve').expect(200);
    await decide(id, 'approve').expect(409);
    const [row] = await t.db.query(
      `SELECT u.status, u.verified_at IS NOT NULL AS verified, p.university_id,
              p.graduation_date::text
       FROM users u JOIN student_profiles p ON p.user_id = u.id WHERE u.id = $1`,
      [user.id],
    );
    expect(row).toEqual({
      status: 'ACTIVE',
      verified: true,
      university_id: 'UNI-01',
      graduation_date: '2999-12-31',
    });
    const audits = await t.db.query('SELECT action, ip_address FROM audit_logs ORDER BY id');
    expect(audits.map((a: { action: string }) => a.action)).toEqual([
      'VERIFICATION_DOCUMENT_VIEWED',
      'VERIFICATION_APPROVED',
    ]);
    expect(audits[0].ip_address).toBeTruthy();
    expect(await t.lastMail(user.email, 'verification-approved')).toContain('approved');
  });

  it('allows one resubmission for each rejection', async () => {
    const { user, token } = await newStudent('retry');
    let id = (await submit(token, 'DEMO-2')).body.data.id as string;
    const first = id;
    for (const attempt of [2, 3]) {
      await decide(id, 'reject', { reason: 'The photo is not readable.' }).expect(200);
      await submit(token, 'DEMO-2').expect(409);
      const again = await submit(token, 'DEMO-2', { path: `${mine}/${id}/resubmit` }).expect(201);
      expect(again.body.data.attemptNumber).toBe(attempt);
      id = again.body.data.id;
    }
    await submit(token, 'DEMO-2', { path: `${mine}/${first}/resubmit` }).expect(409);
    const [{ status }] = await t.db.query('SELECT status FROM users WHERE id = $1', [user.id]);
    expect(status).toBe('PENDING_VERIFICATION');
  });

  it('accepts one student ID for only one account per university', async () => {
    const a = await newStudent('dup-a');
    const b = await newStudent('dup-b');
    const results = await Promise.all([submit(a.token, 'DEMO-DUP'), submit(b.token, 'demo-dup')]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    const loser = results[0].status === 409 ? a : b;
    await submit(loser.token, 'DEMO-DUP', { university: 'UNI-02' }).expect(201);
  });

  it('refuses bad files, dates and real-looking IDs, and keeps no stray files', async () => {
    const { token } = await newStudent('invalid');
    const before = await readdir(t.uploads);
    const fake = Buffer.from('MZ not an image');
    await submit(token, 'DEMO-3', { file: fake }).expect(415);
    await submit(token, 'DEMO-3', { file: Buffer.alloc(10 * 1024 * 1024 + 1) }).expect(413);
    await submit(token, 'DEMO-3', { date: '2020-01-01' }).expect(400);
    await submit(token, '22-12345-1').expect(400);
    await submit(token, 'DEMO-3', { university: 'UNI-99' }).expect(404);
    await t
      .api()
      .post(mine)
      .set(bearer(token))
      .send({ universityId: 'UNI-01', studentIdNumber: 'DEMO-3', graduationDate: '2999-12-31' })
      .expect(400);
    await submit(token, 'DEMO-3').expect(201);
    await submit(token, 'DEMO-3').expect(409);
    expect((await readdir(t.uploads)).length).toBe(before.length + 1);
  });

  it('keeps students and clients out of the staff area', async () => {
    const { token } = await newStudent('nosy');
    await t.addUser(Role.CLIENT, UserStatus.ACTIVE, 'client@test.demo');
    const client = await t.tokenFor('client@test.demo');
    const [{ id }] = await t.db.query('SELECT id FROM verification_requests LIMIT 1');
    for (const path of [queue, `${queue}/${id}`, `${queue}/${id}/document`]) {
      await t.api().get(path).set(bearer(token)).expect(403);
      await t.api().get(path).expect(401);
    }
    await submit(client, 'DEMO-4').expect(403);
    await t.api().get('/api/v1/dev/mail-inbox').set(bearer(staff)).expect(403);
  });

  it('does not reactivate a suspended student through approval', async () => {
    const { user, token } = await newStudent('suspended');
    const { id } = (await submit(token, 'DEMO-5')).body.data;
    await t.db.query("UPDATE users SET status = 'SUSPENDED' WHERE id = $1", [user.id]);
    await decide(id, 'approve').expect(409);
  });

  it('pages through the queue without gaps or repeats', async () => {
    const ids: string[] = [];
    let cursor: string | null = '';
    do {
      const page: Response = await t
        .api()
        .get(queue)
        .query({ limit: 1, ...(cursor ? { cursor } : {}) })
        .set(bearer(staff))
        .expect(200);
      ids.push(...page.body.data.map((r: { id: string }) => r.id));
      cursor = page.body.meta.nextCursor;
    } while (cursor);
    const pending = await t.db.query(
      "SELECT id FROM verification_requests WHERE status = 'PENDING' ORDER BY submitted_at, id",
    );
    expect(pending.length).toBeGreaterThan(2);
    expect(ids).toEqual(pending.map((r: { id: string }) => r.id));
    await t.api().get(queue).query({ cursor: 'bad' }).set(bearer(staff)).expect(400);
    await t.api().get(queue).query({ limit: 101 }).set(bearer(staff)).expect(400);
  });

  it('deletes decided documents before 30 days and keeps the decision', async () => {
    const [{ id, storage_key: key }] = await t.db.query(
      `SELECT r.id, f.storage_key FROM verification_requests r
       JOIN files f ON f.id = r.document_file_id WHERE r.status = 'APPROVED'`,
    );
    const retention = t.app.get(DocumentRetentionService);
    expect(await retention.purgeExpired()).toBe(0);
    await t.db.query(
      "UPDATE verification_requests SET reviewed_at = now() - interval '29 days 1 hour' WHERE id = $1",
      [id],
    );
    expect(await retention.purgeExpired()).toBe(1);
    expect(await readdir(t.uploads)).not.toContain(key);
    await t.api().get(`${queue}/${id}/document`).set(bearer(staff)).expect(404);
    const details = await t.api().get(`${queue}/${id}`).set(bearer(staff)).expect(200);
    expect(details.body.data).toMatchObject({ status: 'APPROVED', hasDocument: false });
  });
});
