import { Role } from '@/common/enums/role.enum';
import { UserStatus } from '@/common/enums/user-status.enum';

import { PASSWORD, startTestApp, TestApp, tokenIn } from './test-app';

describe('Accounts and login', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await startTestApp();
  }, 60000);
  afterAll(async () => t?.close());

  const auth = '/api/v1/auth';
  const student = {
    role: 'STUDENT',
    email: 'new@uni.demo',
    password: PASSWORD,
    fullName: 'New Student',
    acceptedPolicies: true,
  };
  const login = (email: string, password = PASSWORD) =>
    t.api().post(`${auth}/login`).send({ email, password });
  const cookieOf = (response: { headers: Record<string, unknown> }) =>
    (response.headers['set-cookie'] as string[])[0].split(';')[0];
  const refresh = (cookie: string) => t.api().post(`${auth}/refresh`).set('Cookie', cookie);
  const me = (token: string) => t.api().get('/api/v1/me').set('Authorization', `Bearer ${token}`);

  it('registers, blocks login until confirmed, then lets the student in', async () => {
    const created = await t.api().post(`${auth}/register`).send(student).expect(201);
    expect(created.body.data.user).toMatchObject({ id: 'STU-01', status: 'PENDING_EMAIL' });
    expect(created.body.meta.requestId).toBe(created.headers['x-correlation-id']);
    expect(await t.db.query('SELECT policy FROM policy_acceptances ORDER BY policy')).toEqual([
      { policy: 'PRIVACY' },
      { policy: 'TERMS' },
    ]);
    await login(student.email).expect(401);

    const token = tokenIn(await t.lastMail(student.email, 'account-confirmation'));
    await t.api().post(`${auth}/confirm-email`).send({ token }).expect(200);
    await t.api().post(`${auth}/confirm-email`).send({ token }).expect(401);
    const session = await login(student.email).expect(200);
    expect(session.body.data.user.status).toBe('PENDING_VERIFICATION');
  });

  it.each(['ADMIN', 'MODERATOR'])('refuses public registration as %s', async (role) => {
    const response = await t
      .api()
      .post(`${auth}/register`)
      .send({ ...student, role, email: 'evil@uni.demo', organizationName: 'Evil' })
      .expect(400);
    expect(response.type).toBe('application/problem+json');
    expect(response.body.errors[0].field).toBe('role');
  });

  it('refuses missing consent, weak passwords and clients without an organisation', async () => {
    const response = await t
      .api()
      .post(`${auth}/register`)
      .send({ ...student, role: 'CLIENT', password: 'password', acceptedPolicies: 'true' })
      .expect(400);
    expect(response.body.errors.map((e: { field: string }) => e.field).sort()).toEqual(
      expect.arrayContaining(['acceptedPolicies', 'organizationName', 'password']),
    );
  });

  it('creates one account when the same address registers twice at once', async () => {
    const send = () =>
      t
        .api()
        .post(`${auth}/register`)
        .send({ ...student, email: 'twice@uni.demo' });
    const results = await Promise.all([send(), send()]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
  });

  it('limits repeated confirmation messages to three an hour', async () => {
    for (let i = 0; i < 5; i += 1) {
      await t
        .api()
        .post(`${auth}/resend-confirmation`)
        .send({ email: 'twice@uni.demo' })
        .expect(200);
    }
    const [{ count }] = await t.db.query(
      "SELECT count(*)::int FROM emails WHERE template = 'account-confirmation-resend'",
    );
    expect(count).toBe(3);
  });

  it('rotates refresh tokens and closes the family when an old one is reused', async () => {
    await t.addUser(Role.CLIENT, UserStatus.ACTIVE, 'rotate@test.demo');
    const first = await login('rotate@test.demo').expect(200);
    const second = await refresh(cookieOf(first)).expect(200);
    await me(second.body.data.accessToken).expect(200);

    await refresh(cookieOf(first)).expect(401);
    await refresh(cookieOf(second)).expect(401);
    await me(second.body.data.accessToken).expect(401);
    expect(await t.lastMail('rotate@test.demo', 'session-reuse-detected')).toContain('closed');
  });

  it('accepts only one of two simultaneous uses of a refresh token', async () => {
    await t.addUser(Role.CLIENT, UserStatus.ACTIVE, 'race@test.demo');
    const cookie = cookieOf(await login('race@test.demo'));
    const results = await Promise.all([refresh(cookie), refresh(cookie)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 401]);
  });

  it('lists active sessions, revokes one, and logs out everywhere', async () => {
    await t.addUser(Role.CLIENT, UserStatus.ACTIVE, 'sessions@test.demo');
    const a = await login('sessions@test.demo');
    const b = await login('sessions@test.demo');
    const token = a.body.data.accessToken as string;
    const bearer = { Authorization: `Bearer ${token}` };

    const list = await t.api().get(`${auth}/sessions`).set(bearer).set('Cookie', cookieOf(a));
    expect(list.body.data).toHaveLength(2);
    const other = list.body.data.find((s: { current: boolean }) => !s.current);
    await t.api().delete(`${auth}/sessions/${other.id}`).set(bearer).expect(200);
    await t.api().delete(`${auth}/sessions/${other.id}`).set(bearer).expect(404);
    await refresh(cookieOf(b)).expect(401);

    await t.api().delete(`${auth}/sessions`).set(bearer).expect(200);
    await me(token).expect(401);
    await refresh(cookieOf(a)).expect(401);
  });

  it('does not let a user revoke another user session', async () => {
    await t.addUser(Role.CLIENT, UserStatus.ACTIVE, 'owner@test.demo');
    await t.addUser(Role.CLIENT, UserStatus.ACTIVE, 'intruder@test.demo');
    await login('owner@test.demo');
    const [{ id }] = await t.db.query(
      "SELECT s.id FROM refresh_tokens s JOIN users u ON u.id = s.user_id WHERE u.email = 'owner@test.demo'",
    );
    const token = await t.tokenFor('intruder@test.demo');
    await t
      .api()
      .delete(`${auth}/sessions/${id}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(404);
  });

  it('locks after six failures, even when they arrive together', async () => {
    await t.addUser(Role.CLIENT, UserStatus.ACTIVE, 'lock@test.demo');
    await Promise.all(Array.from({ length: 6 }, () => login('lock@test.demo', 'WrongPass!1')));
    await login('lock@test.demo').expect(401);
    expect(await t.lastMail('lock@test.demo', 'account-locked')).toContain('locked');
  });

  it('forgets failures older than one hour', async () => {
    const user = await t.addUser(Role.CLIENT, UserStatus.ACTIVE, 'window@test.demo');
    for (let i = 0; i < 5; i += 1) await login('window@test.demo', 'WrongPass!1').expect(401);
    await t.db.query(
      "UPDATE users SET first_failed_login_at = now() - interval '61 minutes' WHERE id = $1",
      [user.id],
    );
    await login('window@test.demo', 'WrongPass!1').expect(401);
    await login('window@test.demo').expect(200);
  });

  it('resets a password once and ends every session', async () => {
    await t.addUser(Role.CLIENT, UserStatus.ACTIVE, 'reset@test.demo');
    const session = await login('reset@test.demo');
    await t.api().post(`${auth}/forgot-password`).send({ email: 'reset@test.demo' }).expect(200);
    const token = tokenIn(await t.lastMail('reset@test.demo', 'password-reset'));
    const send = () =>
      t.api().post(`${auth}/reset-password`).send({ token, password: 'Another-Pass-9' });
    await send().expect(200);
    await send().expect(401);

    await me(session.body.data.accessToken).expect(401);
    await refresh(cookieOf(session)).expect(401);
    await login('reset@test.demo').expect(401);
    await login('reset@test.demo', 'Another-Pass-9').expect(200);
  });

  it('refuses access and refresh once an account is suspended', async () => {
    const user = await t.addUser(Role.CLIENT, UserStatus.ACTIVE, 'suspend@test.demo');
    const session = await login('suspend@test.demo');
    await t.db.query("UPDATE users SET status = 'SUSPENDED' WHERE id = $1", [user.id]);
    await me(session.body.data.accessToken).expect(401);
    await refresh(cookieOf(session)).expect(401);
  });

  it('answers errors as problem details with a correlation ID and security headers', async () => {
    const missing = await t.api().get('/api/v1/nothing').set('X-Correlation-Id', 'abc-1');
    expect(missing.status).toBe(404);
    expect(missing.headers['x-correlation-id']).toBe('abc-1');
    expect(missing.body).toMatchObject({ status: 404, instance: '/api/v1/nothing' });
    expect(missing.headers['content-security-policy']).toBeDefined();
    expect(missing.headers['x-content-type-options']).toBe('nosniff');

    const malformed = await t
      .api()
      .post(`${auth}/login`)
      .set('Content-Type', 'application/json')
      .send('{bad');
    expect(malformed.status).toBe(400);
  });

  it('keeps IDs unique past 99', async () => {
    await t.db.query("SELECT setval('skillbridge_user_client_seq', 98)");
    const ids = [];
    for (const n of [1, 2, 3]) {
      ids.push((await t.addUser(Role.CLIENT, UserStatus.ACTIVE, `serial${n}@test.demo`)).id);
    }
    expect(ids).toEqual(['CLI-99', 'CLI-100', 'CLI-101']);
  });
});
