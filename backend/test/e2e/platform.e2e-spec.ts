import { Role } from '@/common/enums/role.enum';
import { UserStatus } from '@/common/enums/user-status.enum';
import { totpCode, currentStep } from '@/auth/totp';
import { QueueService } from '@/platform/queue.service';

import { createMarket, Market, Person } from './market';
import { PASSWORD, PNG, startTestApp, TestApp } from './test-app';

describe('Two-factor login, skills, settings and administration', () => {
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

  it('turns two-factor login on, accepts each code once and offers recovery codes', async () => {
    const setup = await m.call(client, 'post', 'auth/2fa/setup');
    const { secret } = setup.body.data;
    await m
      .call(client, 'post', 'auth/2fa/enable', { code: '000000' })
      .expect((r) => expect(r.status).toBeGreaterThanOrEqual(400));
    const enabled = await m.call(client, 'post', 'auth/2fa/enable', { code: totpCode(secret) });
    expect(enabled.status).toBeLessThan(300);
    const codes = JSON.stringify(enabled.body).match(/[a-z0-9]{4,}-[a-z0-9-]{4,}/gi) ?? [];
    const login = (twoFactorCode?: string) =>
      t
        .api()
        .post('/api/v1/auth/login')
        .send({ email: client.email, password: PASSWORD, ...(twoFactorCode && { twoFactorCode }) });
    expect((await login().expect(401)).body.type).toContain('two-factor-required');
    const code = totpCode(secret, currentStep() + 1);
    await login(code).expect(200);
    await login(code).expect(401);
    const recovery = codes.find((value) => !value.includes('correlation')) as string;
    const first = await login(recovery);
    if (first.status === 200) await login(recovery).expect(401);
    expect(first.status).toBe(200);
  });

  it('keeps staff out until two-factor login is on', async () => {
    const user = await t.addUser(Role.MODERATOR, UserStatus.ACTIVE, 'fresh@m.demo');
    await t.db.query('UPDATE users SET totp_enabled_at = NULL, totp_secret = NULL WHERE id = $1', [
      user.id,
    ]);
    const login = await t
      .api()
      .post('/api/v1/auth/login')
      .send({ email: user.email, password: PASSWORD })
      .expect(200);
    const fresh = { ...user, token: login.body.data.accessToken } as Person;
    const refused = await m.call(fresh, 'get', 'admin/users').expect(403);
    expect(refused.body.type).toContain('two-factor-setup-required');
    expect((await m.call(fresh, 'post', 'auth/2fa/setup')).status).toBeLessThan(300);
  });

  it('proves skills by quiz and certificate', async () => {
    const [quizSkill, certificateSkill] = m.skillIds;
    for (const skillId of [quizSkill, certificateSkill]) {
      await m
        .call(student, 'post', 'me/student-skills', { skillId, level: 'INTERMEDIATE' })
        .expect(201);
    }
    await m.call(student, 'get', `skill-assessments/${quizSkill}`).expect(404);
    await t.db.query(
      `INSERT INTO skill_questions (skill_id, question, options, correct_option)
       SELECT $1, 'Question ' || n, '["a","b"]', 1 FROM generate_series(1, 4) n`,
      [quizSkill],
    );
    const quiz = await m.call(student, 'get', `skill-assessments/${quizSkill}`).expect(200);
    expect(JSON.stringify(quiz.body)).not.toMatch(/correct/i);
    const answers = quiz.body.data.questions.map((question: { id: string }) => ({
      questionId: question.id,
      option: 1,
    }));
    const result = await m.call(student, 'post', `me/skill-assessments/${quizSkill}/attempts`, {
      answers,
    });
    expect(result.body.data).toMatchObject({ score: 100, passed: true });
    await m.call(student, 'get', `skill-assessments/${quizSkill}`).expect(409);

    const uploaded = await t
      .api()
      .post(`/api/v1/me/student-skills/${certificateSkill}/certificate`)
      .set('Authorization', `Bearer ${student.token}`)
      .attach('document', PNG, 'certificate.png');
    expect(uploaded.status).toBeLessThan(300);
    const reviewsOf = async () =>
      (await m.call(student, 'get', 'me/student-profile').expect(200)).body.data;
    expect((await reviewsOf()).certificates).toEqual([
      { skillId: certificateSkill, status: 'PENDING', rejectionReason: null },
    ]);
    const queue = await m.call(m.admin, 'get', 'admin/skill-certificates').expect(200);
    expect(
      (await m.call(m.admin, 'post', `admin/skill-certificates/${queue.body.data[0].id}/approve`))
        .status,
    ).toBeLessThan(300);
    const profile = await m.call(null, 'get', `students/${student.id}`).expect(200);
    const evidence = profile.body.data.skills
      .map((skill: { evidenceSource: string }) => skill.evidenceSource)
      .sort();
    expect(evidence).toEqual(['CERTIFICATE_BACKED', 'QUIZ_ASSESSED']);
    expect(JSON.stringify(profile.body)).not.toContain(student.email);
    expect((await reviewsOf()).certificates[0].status).toBe('APPROVED');
    expect(profile.body.data).not.toHaveProperty('certificates');
  });

  it('tells a student about a rejected skill proposal', async () => {
    const author = await m.person(Role.STUDENT);
    const categoryId = (await m.call(null, 'get', 'skills')).body.data[0].id;
    await m.call(author, 'post', 'me/skill-proposals', { name: 'Juggling', categoryId });
    const queue = await m.call(m.admin, 'get', 'admin/skill-proposals').expect(200);
    const { id } = queue.body.data.find((item: { name: string }) => item.name === 'Juggling');
    const reason = 'This is not a digital skill.';
    await m.call(m.admin, 'post', `admin/skill-proposals/${id}/reject`, { reason }).expect(204);
    const own = await m.call(author, 'get', 'me/student-profile').expect(200);
    expect(own.body.data.proposals).toEqual([
      { id, name: 'Juggling', status: 'REJECTED', rejectionReason: reason },
    ]);
  });

  it('lets an administrator hide a skill and show it again', async () => {
    const all = async () =>
      (await m.call(m.admin, 'get', 'admin/skill-categories').expect(200)).body.data.flatMap(
        (category: { skills: { id: string; isActive: boolean }[] }) => category.skills,
      );
    const [skill] = await all();
    await m.call(m.admin, 'patch', `admin/skills/${skill.id}`, { isActive: false }).expect(200);
    const visible = await m.call(null, 'get', 'skills').expect(200);
    expect(JSON.stringify(visible.body)).not.toContain(`"${skill.id}"`);
    expect(await all()).toContainEqual({ ...skill, isActive: false });
    await m.call(m.admin, 'patch', `admin/skills/${skill.id}`, { isActive: true }).expect(200);
    await m.call(student, 'get', 'admin/skill-categories').expect(403);
  });

  it('asks a student to verify again after a graduation change', async () => {
    const changing = await m.person(Role.STUDENT);
    await m
      .call(changing, 'patch', 'me/student-profile', { graduationDate: '2098-01-01' })
      .expect(200);
    expect((await m.call(changing, 'get', 'me').expect(200)).body.data.status).toBe(
      'PENDING_VERIFICATION',
    );
    expect(await m.notices(changing)).toContain('verification.required');
  });

  it('applies changed settings to new work only, and logs the change', async () => {
    await m.call(m.admin, 'patch', 'admin/configuration', { platformFeePercent: 90 }).expect(400);
    await m.call(client, 'get', 'admin/configuration').expect(403);
    const old = await m.awarded(client, student);
    await m.call(m.admin, 'patch', 'admin/configuration', { platformFeePercent: 12.5 }).expect(200);
    const fresh = await m.awarded(client, student);
    const fee = async (id: string) =>
      (await m.call(client, 'get', `contracts/${id}`)).body.data.feePoisha;
    expect([await fee(old.contractId), await fee(fresh.contractId)]).toEqual([10_000, 12_500]);
    const log = await m
      .call(m.admin, 'get', 'admin/audit-logs?action=SETTINGS_UPDATED')
      .expect(200);
    expect(log.body.data[0]).toMatchObject({
      beforeValues: { platformFeePercent: 10 },
      afterValues: { platformFeePercent: 12.5 },
    });
  });

  it('reports metrics as JSON and CSV', async () => {
    const metrics = await m.call(m.admin, 'get', 'admin/analytics').expect(200);
    expect(metrics.body.data.metrics.jobsPublished).toBeGreaterThan(0);
    const csv = await m.call(m.admin, 'get', 'admin/analytics/export').expect(200);
    expect(csv.headers['content-type']).toContain('text/csv');
    expect(csv.text).toContain('jobsPublished,');
    await m.call(m.admin, 'get', 'admin/analytics?from=2026-02-01&to=2026-01-01').expect(400);
  });

  it('respects notification preferences', async () => {
    const quiet = await m.person(Role.CLIENT);
    await m
      .call(quiet, 'patch', 'notification-preferences', {
        preferences: [{ category: 'BIDS', inApp: false, email: false }],
      })
      .expect(200);
    await m.bid(await m.person(Role.STUDENT), await m.openJob(quiet));
    expect(await m.notices(quiet)).not.toContain('bid.received');
    expect(await t.lastMail(quiet.email, 'bid.received')).toBe('');
  });

  it('retries failed background work three times, then shows it to administrators', async () => {
    const queue = t.app.get(QueueService);
    let calls = 0;
    queue.register('always-fails', async () => {
      calls += 1;
      throw new Error('simulated failure');
    });
    const done = jest.fn();
    queue.register('works', async () => done());
    await queue.add(t.db.manager, 'always-fails', {});
    await queue.add(t.db.manager, 'works', {});
    for (let round = 0; round < 6; round += 1) {
      await queue.drain();
      await t.db.query("UPDATE job_queue SET run_at = now() WHERE status = 'PENDING'");
    }
    expect(calls).toBe(4);
    expect(done).toHaveBeenCalledTimes(1);
    const failed = await m.call(m.admin, 'get', 'admin/queue/failed').expect(200);
    expect(failed.body.data[0]).toMatchObject({
      type: 'always-fails',
      lastError: 'simulated failure',
    });
    await m.call(m.admin, 'post', `admin/queue/failed/${failed.body.data[0].id}/retry`).expect(204);
    const health = await m.call(null, 'get', 'health/readiness').expect(200);
    expect(health.body.data.queue).toHaveProperty('pending');
  });
});
