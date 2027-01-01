import { Role } from '@/common/enums/role.enum';

import { createMarket, inDays, Market, Person } from './market';
import { startTestApp, TestApp } from './test-app';

describe('Contracts and delivery', () => {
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

  const set = (contractId: string, changes: string) =>
    t.db.query(`UPDATE contracts SET ${changes} WHERE id = $1`, [contractId]);

  it('goes from award to payment, and reports the fee', async () => {
    const rival = await m.person(Role.STUDENT);
    const jobId = await m.openJob(client);
    const bidId = await m.bid(student, jobId);
    const rivalBid = await m.bid(rival, jobId);
    const award = await m.call(client, 'post', `jobs/${jobId}/award`, { bidId }).expect(201);
    const contractId = award.body.data.id;
    expect(award.body.data).toMatchObject({
      status: 'AWAITING_ESCROW',
      amountPoisha: 100_000,
      feePoisha: 10_000,
      studentReceivesPoisha: 90_000,
    });
    const bidStatus = async (who: Person, id: string) =>
      (await m.call(who, 'get', `bids/${id}`).expect(200)).body.data.status;
    expect(await bidStatus(rival, rivalBid)).toBe('STANDBY');
    await m.submit(student, contractId).expect(409);

    await m.topUp(client, 100_000);
    await m.fund(client, contractId).expect(200);
    expect(await m.wallet(client)).toMatchObject({ availablePoisha: 0, lockedPoisha: 100_000 });
    expect(await bidStatus(rival, rivalBid)).toBe('REJECTED');

    const first = await m.submit(student, contractId).expect(201);
    await m
      .call(client, 'post', `submissions/${first.body.data.id}/revision-request`, {
        explanation: 'short',
      })
      .expect(400);
    await m
      .call(client, 'post', `submissions/${first.body.data.id}/revision-request`, {
        explanation: 'Please use larger letters in the title of the poster.',
      })
      .expect(201);
    const second = await m.submit(student, contractId).expect(201);
    expect(second.body.data.version).toBe(2);
    const outsider = await m.person(Role.STUDENT);
    await m.call(outsider, 'get', `contracts/${contractId}`).expect(404);
    await m.call(outsider, 'get', `files/${second.body.data.files[0].fileId}`).expect(404);
    const file = await m
      .call(client, 'get', `files/${second.body.data.files[0].fileId}`)
      .expect(200);
    expect(file.headers['content-disposition']).toMatch(/^attachment/);
    await m.call(student, 'delete', `files/${second.body.data.files[0].fileId}`).expect(409);

    await m.call(student, 'post', `contracts/${contractId}/approve`, {}).expect(403);
    await m
      .call(client, 'post', `contracts/${contractId}/approve`, { portfolioConsent: true })
      .expect(200);
    expect(await m.wallet(client)).toMatchObject({ availablePoisha: 0, lockedPoisha: 0 });
    expect(await m.wallet(student)).toMatchObject({ availablePoisha: 90_000 });
    const profile = await m.call(null, 'get', `students/${student.id}`).expect(200);
    expect(profile.body.data).toMatchObject({ completedContractCount: 1 });
    expect(profile.body.data.portfolio).toHaveLength(1);
    expect(await m.notices(student)).toEqual(
      expect.arrayContaining([
        'bid.awarded',
        'escrow.funded',
        'revision.requested',
        'payment.released',
      ]),
    );
  });

  it('allows one winner when two bids are awarded at once', async () => {
    const rival = await m.person(Role.STUDENT);
    const jobId = await m.openJob(client);
    const bids = [await m.bid(student, jobId), await m.bid(rival, jobId)];
    const results = await Promise.all(
      bids.map((bidId) => m.call(client, 'post', `jobs/${jobId}/award`, { bidId })),
    );
    expect(results.map((response) => response.status).sort()).toEqual([201, 409]);
  });

  it('reopens the job when an unfunded contract is cancelled or runs out of time', async () => {
    const rival = await m.person(Role.STUDENT);
    const jobId = await m.openJob(client);
    const bidId = await m.bid(student, jobId);
    const rivalBid = await m.bid(rival, jobId);
    const award = async (id: string) =>
      (await m.call(client, 'post', `jobs/${jobId}/award`, { bidId: id }).expect(201)).body.data.id;
    await m.call(student, 'post', `contracts/${await award(bidId)}/cancel`).expect(200);
    const own = await m.call(student, 'get', `bids/${bidId}`).expect(200);
    expect(own.body.data).toMatchObject({ status: 'WITHDRAWN', jobStatus: 'OPEN' });

    const contractId = await award(rivalBid);
    await set(contractId, "funding_due_at = now() - interval '1 second'");
    await m.fund(client, contractId, { outcome: 'SUCCESS' }).expect(409);
    await t.tick();
    expect(await m.status(client, contractId)).toBe('CANCELLED');
    const again = await m.call(rival, 'get', `bids/${rivalBid}`).expect(200);
    expect(again.body.data).toMatchObject({ status: 'ACTIVE', jobStatus: 'OPEN' });
  });

  it('handles extensions, overdue work and the refund after the grace period', async () => {
    const { contractId } = await m.funded(client, student);
    const ask = (days: number) =>
      m.call(student, 'post', `contracts/${contractId}/extensions`, {
        requestedDeadline: inDays(days),
        reason: 'I need a little more time.',
      });
    const answer = async (action: string) => {
      const contract = await m.call(client, 'get', `contracts/${contractId}`).expect(200);
      const { id } = contract.body.data.extensions.at(-1);
      return m.call(client, 'post', `contracts/${contractId}/extensions/${id}/${action}`);
    };
    await ask(1).expect(400);
    await ask(6).expect(201);
    await ask(7).expect(409);
    expect((await answer('reject')).status).toBe(200);
    for (const days of [7, 8]) {
      await ask(days).expect(201);
      expect((await answer('approve')).status).toBe(200);
    }
    await ask(9).expect(409);

    await m.call(client, 'post', `contracts/${contractId}/cancel`).expect(409);
    await set(contractId, "deadline_at = now() - interval '1 hour'");
    await t.tick();
    expect(await m.status(student, contractId)).toBe('OVERDUE');
    await m.call(client, 'post', `contracts/${contractId}/cancel`).expect(409);
    await set(contractId, "deadline_at = now() - interval '49 hours'");
    await m.call(client, 'post', `contracts/${contractId}/cancel`).expect(200);
    expect(await m.wallet(client)).toMatchObject({ availablePoisha: 100_000, lockedPoisha: 0 });
    const profile = await m.call(null, 'get', `students/${student.id}`).expect(200);
    expect(profile.body.data.missedDeadlineCount).toBe(1);
  });

  it('refunds in full after an agreed cancellation or a student withdrawal', async () => {
    const first = await m.funded(client, student);
    const path = `contracts/${first.contractId}/cancellation-requests`;
    const request = async () => {
      const response = await m
        .call(client, 'post', path, { reason: 'Our event was called off.' })
        .expect(201);
      return response.body.data.cancellationRequests.at(-1).id as string;
    };
    await m.call(student, 'post', `${path}/${await request()}/decline`).expect(200);
    await m.call(student, 'post', `${path}/${await request()}/accept`).expect(200);
    expect(await m.status(client, first.contractId)).toBe('REFUNDED');
    await m
      .call(client, 'post', `contracts/${first.contractId}/reviews`, { rating: 5 })
      .expect(409);

    const second = await m.funded(client, student);
    await m.call(student, 'post', `contracts/${second.contractId}/withdraw`, {}).expect(400);
    await m
      .call(student, 'post', `contracts/${second.contractId}/withdraw`, { confirm: true })
      .expect(200);
    expect(await m.wallet(client)).toMatchObject({ availablePoisha: 100_000, lockedPoisha: 0 });
    const profile = await m.call(null, 'get', `students/${student.id}`).expect(200);
    expect(profile.body.data.withdrawnContractCount).toBe(1);
  });

  it('approves automatically only after two reminders and the full period', async () => {
    const { contractId } = await m.funded(client, student);
    await m.submit(student, contractId).expect(201);
    await m.call(m.admin, 'post', `contracts/${contractId}/auto-approve`).expect(409);
    await set(contractId, "review_due_at = now() - interval '1 day'");
    await t.tick();
    expect(await m.status(client, contractId)).toBe('IN_REVIEW');
    await t.tick();
    // The second reminder leaves the client time to answer, even after an outage.
    expect(await m.status(client, contractId)).toBe('IN_REVIEW');
    await set(contractId, "review_due_at = now() - interval '1 second'");
    await t.tick();
    expect(await m.status(client, contractId)).toBe('COMPLETED');
    expect(await m.wallet(student)).toMatchObject({ availablePoisha: 90_000 });
    const types = await m.notices(client);
    expect(types.filter((type) => type === 'work.review-reminder')).toHaveLength(2);
  });

  it('limits revisions and active contracts', async () => {
    const { contractId } = await m.funded(client, student);
    for (let round = 1; round <= 4; round += 1) {
      const { body } = await m.submit(student, contractId).expect(201);
      await m
        .call(client, 'post', `submissions/${body.data.id}/revision-request`, {
          explanation: 'Please change the colours and the layout of it.',
        })
        .expect(round <= 3 ? 201 : 409);
    }
    await m.awarded(client, student);
    await m.awarded(client, student);
    const jobId = await m.openJob(client);
    await m.call(student, 'post', `jobs/${jobId}/bids`, m.bidBody).expect(403);
    await m
      .call(m.admin, 'patch', `admin/users/${student.id}/contract-cap`, { contractCap: 4 })
      .expect(200);
    await m.bid(student, jobId);
  });

  it('refuses dangerous files', async () => {
    const { contractId } = await m.funded(client, student);
    const send = (content: Buffer, name: string) =>
      t
        .api()
        .post(`/api/v1/contracts/${contractId}/submissions`)
        .set('Authorization', `Bearer ${student.token}`)
        .field('message', 'Here is the finished work.')
        .attach('files', content, name);
    await send(Buffer.from('MZ fake program'), 'photo.png').expect(415);
    await send(Buffer.from('PK\u0003\u0004 archive'), 'work.zip').expect(415);
    await send(Buffer.from('<script>alert(1)</script>'), 'page.html').expect(415);
    expect(await m.status(client, contractId)).toBe('IN_PROGRESS');
  });
});
