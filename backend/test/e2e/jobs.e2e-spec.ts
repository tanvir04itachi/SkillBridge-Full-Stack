import { Role } from '@/common/enums/role.enum';

import { createMarket, inDays, LONG, Market, Person } from './market';
import { startTestApp, TestApp } from './test-app';

describe('Jobs, search, matching and bids', () => {
  let t: TestApp;
  let m: Market;
  let client: Person;
  let student: Person;
  beforeAll(async () => {
    t = await startTestApp();
    m = await createMarket(t);
    client = await m.person(Role.CLIENT);
    student = await m.person(Role.STUDENT);
  }, 60000);
  afterAll(async () => t?.close());

  it('publishes only a complete job with the integrity confirmation', async () => {
    const created = await m
      .call(client, 'post', 'jobs', { title: 'Design a simple logo' })
      .expect(201);
    const { id } = created.body.data;
    expect(created.body.data.status).toBe('DRAFT');
    await m.call(client, 'post', `jobs/${id}/publish`, {}).expect(400);
    const incomplete = await m.publish(client, id).expect(400);
    expect(incomplete.body.errors.map((error: { field: string }) => error.field)).toContain(
      'skills',
    );
    await m.call(null, 'get', `jobs/${id}`).expect(404);
    await m.call(student, 'get', `jobs/${id}`).expect(404);
    await m
      .call(client, 'patch', `jobs/${id}`, { ...m.jobBody(), budgetMinPoisha: 100 })
      .expect(200);
    await m.publish(client, id).expect(400);
    await m.call(client, 'patch', `jobs/${id}`, { budgetMinPoisha: 50_000 }).expect(200);
    await m.publish(client, id).expect(200);
    await m.publish(client, id).expect(409);
    const visible = await m.call(null, 'get', `jobs/${id}`).expect(200);
    expect(visible.body.data).not.toHaveProperty('moderationStatus');
    await m
      .call(await m.person(Role.CLIENT), 'patch', `jobs/${id}`, { title: 'Not your job here' })
      .expect(404);
    await m.call(student, 'post', 'jobs', m.jobBody()).expect(403);
  });

  it('holds prohibited text for a moderator, who can publish or refuse it', async () => {
    const change = { description: `Please take my exam for me. ${LONG}` };
    const first = await m.draft(client, change);
    const held = await m.publish(client, first).expect(200);
    expect(held.body.data).toMatchObject({ status: 'DRAFT', moderationStatus: 'PENDING' });
    await m.call(client, 'patch', `jobs/${first}`, { title: 'Another title for it' }).expect(409);
    const report = async (jobId: string) => {
      const queue = await m.call(m.admin, 'get', 'admin/reports').expect(200);
      return queue.body.data.find((item: { targetId: string }) => item.targetId === jobId);
    };
    const found = await report(first);
    expect(found).toMatchObject({ isAutomatic: true, reason: 'PROHIBITED_CONTENT' });
    const reason = 'This is honest tutoring work.';
    await m
      .call(m.admin, 'post', `admin/reports/${found.id}/resolve`, { decision: 'DISMISSED', reason })
      .expect(204);
    expect((await m.call(null, 'get', `jobs/${first}`).expect(200)).body.data.status).toBe('OPEN');

    const second = await m.draft(client, change);
    await m.publish(client, second).expect(200);
    await m
      .call(m.admin, 'post', `admin/reports/${(await report(second)).id}/resolve`, {
        decision: 'UPHELD',
        reason: 'Exam help is not permitted.',
      })
      .expect(204);
    await m.call(null, 'get', `jobs/${second}`).expect(404);
    expect(await m.notices(client)).toEqual(
      expect.arrayContaining(['job.published', 'job.refused']),
    );

    const open = await m.openJob(client);
    await m.call(client, 'patch', `jobs/${open}`, change).expect(422);
  });

  it('searches by words, small spelling mistakes, filters and order, page by page', async () => {
    const other = await m.person(Role.CLIENT);
    const ids = [
      await m.openJob(other, { title: 'Translate a brochure quickly', budgetMaxPoisha: 300_000 }),
      await m.openJob(other, { title: 'Translate the manual slowly', budgetMaxPoisha: 900_000 }),
      await m.openJob(other, { title: 'Translate one short letter', budgetMaxPoisha: 600_000 }),
    ];
    const find = async (query: string) =>
      (await m.call(null, 'get', `jobs?${query}`).expect(200)).body;
    const idsOf = (body: { data: Array<{ id: string }> }) => body.data.map((job) => job.id);

    expect(idsOf(await find('q=translating')).sort()).toEqual([...ids].sort());
    expect(idsOf(await find('q=translte'))).toEqual(expect.arrayContaining(ids));
    const first = await find('q=translate&sort=budget_desc&limit=2');
    expect(idsOf(first)).toEqual([ids[1], ids[2]]);
    const next = await find(`q=translate&sort=budget_desc&limit=2&cursor=${first.meta.nextCursor}`);
    expect(idsOf(next)).toEqual([ids[0]]);
    expect(next.meta.hasMore).toBe(false);
    expect(idsOf(await find('q=translate&minBudget=700000'))).toEqual([ids[1]]);
    expect(idsOf(await find(`q=translate&deadlineBefore=${inDays(1)}`))).toEqual([]);
    expect(idsOf(await find('q=%27;DROP TABLE jobs--'))).toEqual([]);
    await m.call(null, 'get', `jobs?sort=deadline&cursor=${first.meta.nextCursor}`).expect(400);
    await m.call(null, 'get', 'jobs?sort=match_score').expect(403);
    await m.call(null, 'get', 'jobs?sort=deadline').expect(200);
    const scored = await m.call(student, 'get', 'jobs?sort=match_score&limit=2').expect(200);
    expect(scored.body.data[0].matchScore).toBeGreaterThanOrEqual(scored.body.data[1].matchScore);
  });

  it('recommends, invites and respects blocks', async () => {
    const jobId = await m.openJob(client);
    await m
      .call(student, 'post', 'me/student-skills', { skillId: m.skillIds[0], level: 'ADVANCED' })
      .expect(201);
    const recommended = () =>
      m.call(client, 'get', `jobs/${jobId}/recommended-students`).expect(200);
    const top = (await recommended()).body.data[0];
    expect(top).toMatchObject({ studentId: student.id, isInvited: false });
    expect(top.reasons).toHaveLength(2);
    expect(JSON.stringify(top)).not.toContain('@');
    const jobs = await m.call(student, 'get', 'me/recommended-jobs').expect(200);
    expect(jobs.body.data.map((job: { id: string }) => job.id)).toContain(jobId);

    const invite = () =>
      m.call(client, 'post', `jobs/${jobId}/invitations`, { studentId: student.id });
    await invite().expect(201);
    await invite().expect(409);
    expect(await m.notices(student)).toContain('job.invitation');

    await m.call(student, 'post', 'me/blocks', { userId: client.id }).expect((response) => {
      expect(response.status).toBeLessThan(300);
    });
    const after = (await recommended()).body.data.map(
      (item: { studentId: string }) => item.studentId,
    );
    expect(after).not.toContain(student.id);
    await m.call(student, 'post', `jobs/${jobId}/bids`, m.bidBody).expect(403);
    await m.call(student, 'delete', `me/blocks/${client.id}`).expect(204);
  });

  it('enforces the bidding rules and keeps amounts private', async () => {
    const jobId = await m.openJob(client, { deadlineAt: inDays(10) });
    const place = (who: Person, change: object) =>
      m.call(who, 'post', `jobs/${jobId}/bids`, { ...m.bidBody, ...change });
    await place(student, { amountPoisha: 10 }).expect(400);
    await place(student, { deliveryDays: 11 }).expect(400);
    await place(client, {}).expect(403);
    const both = await Promise.all([place(student, {}), place(student, {})]);
    expect(both.map((response) => response.status).sort()).toEqual([201, 409]);

    const rival = await m.person(Role.STUDENT);
    const bidId = await m.bid(rival, jobId, { amountPoisha: 150_000 });
    await m.call(student, 'get', `bids/${bidId}`).expect(404);
    await m.call(student, 'get', `jobs/${jobId}/bids`).expect(403);
    await m.call(await m.person(Role.CLIENT), 'get', `jobs/${jobId}/bids`).expect(404);
    const list = await m.call(client, 'get', `jobs/${jobId}/bids`).expect(200);
    expect(list.body.data).toHaveLength(2);
    await m
      .call(client, 'patch', `jobs/${jobId}`, { title: 'Changed after the first bid' })
      .expect(409);

    await m.call(rival, 'delete', `bids/${bidId}`).expect(204);
    await m.bid(rival, jobId);
    await m.call(client, 'post', `jobs/${jobId}/close-bidding`).expect(200);
    await place(await m.person(Role.STUDENT), {}).expect(409);
    await m.call(client, 'post', `jobs/${jobId}/cancel`).expect(200);
    expect(await m.notices(rival)).toContain('bid.rejected');
  });

  it('refuses students who are not verified, on a study break or graduated', async () => {
    const jobId = await m.openJob(client);
    const place = (who: Person) => m.call(who, 'post', `jobs/${jobId}/bids`, m.bidBody);
    const pausing = await m.person(Role.STUDENT);
    const endsOn = inDays(10).slice(0, 10);
    await m.call(pausing, 'post', 'me/study-mode', { endsOn }).expect((response) => {
      expect(response.status).toBeLessThan(300);
    });
    await place(pausing).expect(403);
    await m.call(pausing, 'delete', 'me/study-mode').expect(204);
    await place(pausing).expect(201);
    const graduate = await m.person(Role.STUDENT);
    await t.db.query(
      'UPDATE student_profiles SET graduation_date = current_date - 40 WHERE user_id = $1',
      [graduate.id],
    );
    await place(graduate).expect(403);
    await m.call(graduate, 'post', 'me/alumni-access/activate').expect((response) => {
      expect(response.status).toBeLessThan(300);
    });
    await place(graduate).expect(201);
  });

  it('expires jobs after the deadline', async () => {
    const jobId = await m.openJob(client);
    await m.bid(student, jobId);
    await t.db.query("UPDATE jobs SET deadline_at = now() - interval '1 minute' WHERE id = $1", [
      jobId,
    ]);
    await m.call(client, 'post', `jobs/${jobId}/award`, { bidId: 'BID-01' }).expect(404);
    await t.tick();
    const job = await m.call(client, 'get', `jobs/${jobId}`).expect(200);
    expect(job.body.data.status).toBe('EXPIRED');
    expect(await m.notices(client)).toContain('job.expired');
  });
});
