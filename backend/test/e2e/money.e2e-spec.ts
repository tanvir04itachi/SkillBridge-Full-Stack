import { randomUUID } from 'node:crypto';

import { Role } from '@/common/enums/role.enum';
import { SYSTEM_ACTOR } from '@/common/types/actor.type';
import { MockGatewayAdapter } from '@/payments/mock-gateway.adapter';
import { available, LedgerService, locked, system } from '@/wallet/ledger.service';

import { createMarket, Market, Person } from './market';
import { startTestApp, TestApp } from './test-app';

describe('Virtual money', () => {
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
  afterEach(async () => {
    jest.restoreAllMocks();
    await m.expectBalanced();
  });
  afterAll(async () => t?.close());

  const webhook = (body: string, signature: string) =>
    t
      .api()
      .post('/api/v1/payments/webhook')
      .set('Content-Type', 'application/json')
      .set('X-Gateway-Signature', signature)
      .send(body);

  it('funds once when the same request arrives many times', async () => {
    const { contractId } = await m.awarded(client, student);
    await m.topUp(client, 250_000);
    const key = randomUUID();
    const same = await Promise.all(
      Array.from({ length: 10 }, () => m.fund(client, contractId, {}, key)),
    );
    expect(same.map((response) => response.status)).toEqual(Array(10).fill(200));
    expect(await m.wallet(client)).toMatchObject({
      availablePoisha: 150_000,
      lockedPoisha: 100_000,
    });
    await m.fund(client, contractId).expect(409);
    await m.fund(client, contractId, { outcome: 'SUCCESS' }, key).expect(409);
    await t
      .api()
      .post(`/api/v1/contracts/${contractId}/escrow/fund`)
      .set('Authorization', `Bearer ${client.token}`)
      .send({ paymentMethod: 'MOCK_WALLET' })
      .expect(400);
  });

  it('completes, fails and times out through signed gateway events', async () => {
    const { contractId } = await m.awarded(client, student);
    const failed = await m.fund(client, contractId, { outcome: 'FAILURE' }).expect(200);
    expect(failed.body.data).toMatchObject({ status: 'PAYMENT_FAILED' });
    const late = await m.fund(client, contractId, { outcome: 'TIMEOUT' }).expect(200);
    expect(late.body.data.payment.status).toBe('TIMED_OUT');
    const started = await m.fund(client, contractId).expect(200);
    expect(started.body.data).toMatchObject({ status: 'PAYMENT_REQUIRED' });
    const paymentId = started.body.data.payment.id;
    await m
      .call(await m.person(Role.CLIENT), 'post', `payments/mock/${paymentId}/complete`)
      .expect(404);
    const done = await m.call(client, 'post', `payments/mock/${paymentId}/complete`).expect(200);
    expect(done.body.data.status).toBe('FUNDED');
    expect(await m.status(client, contractId)).toBe('IN_PROGRESS');
  });

  it('ignores repeated events, refuses forged ones and credits late payments', async () => {
    const { contractId } = await m.awarded(client, student);
    const gateway = t.app.get(MockGatewayAdapter);
    const started = await m.fund(client, contractId).expect(200);
    const payment = { paymentId: started.body.data.payment.id, amountPoisha: 100_000 };
    const wrong = await gateway.execute({ ...payment, amountPoisha: 1 }, 'SUCCESS');
    await webhook(wrong.body, wrong.signature).expect(200);
    expect(await m.status(client, contractId)).toBe('AWAITING_ESCROW');
    const event = await gateway.execute(payment, 'SUCCESS');
    await webhook(event.body, 't=1,v1=forged').expect(401);

    await m.call(client, 'post', `contracts/${contractId}/cancel`).expect(200);
    const results = await Promise.all(
      Array.from({ length: 5 }, () => webhook(event.body, event.signature)),
    );
    const statuses = results.map((response) => response.body.data.status).sort();
    expect(statuses).toEqual(['duplicate', 'duplicate', 'duplicate', 'duplicate', 'processed']);
    expect(await m.wallet(client)).toMatchObject({ availablePoisha: 100_000, lockedPoisha: 0 });
  });

  it('survives an unavailable gateway', async () => {
    const { contractId } = await m.awarded(client, student);
    const create = jest
      .spyOn(t.app.get(MockGatewayAdapter), 'create')
      .mockRejectedValue(new Error('down'));
    const started = await m.fund(client, contractId).expect(200);
    expect(create).toHaveBeenCalledTimes(4);
    create.mockRestore();
    await t.drain();
    const [payment] = await t.db.query('SELECT gateway_reference FROM payments WHERE id = $1', [
      started.body.data.payment.id,
    ]);
    expect(payment.gateway_reference).toMatch(/^MOCK-/);
  });

  it('stays correct under 100 simultaneous movements', async () => {
    const ledger = t.app.get(LedgerService);
    const people = [client, student, await m.person(Role.CLIENT)];
    await m.topUp(client, 1_000);
    const results = await Promise.allSettled(
      Array.from({ length: 100 }, (_item, index) => {
        const from = people[index % 3];
        const to = people[(index + 1) % 3];
        return t.db.transaction((manager) =>
          ledger.post(manager, {
            type: 'TEST',
            key: `parallel:${client.id}:${index}`,
            actor: SYSTEM_ACTOR,
            lines: [
              { account: available(from.id), direction: 'DEBIT', amountPoisha: 100 },
              { account: available(to.id), direction: 'CREDIT', amountPoisha: 100 },
            ],
          }),
        );
      }),
    );
    expect(results.some((result) => result.status === 'fulfilled')).toBe(true);
    const balances = await Promise.all(people.map((who) => m.wallet(who)));
    expect(balances.every((wallet) => wallet.availablePoisha >= 0)).toBe(true);
    expect(balances.reduce((sum, wallet) => sum + wallet.availablePoisha, 0)).toBe(1_000);
  });

  it('runs 100 escrow operations in parallel without losing or creating money', async () => {
    const clients = await Promise.all(Array.from({ length: 10 }, () => m.person(Role.CLIENT)));
    const students = await Promise.all(Array.from({ length: 10 }, () => m.person(Role.STUDENT)));
    const contracts = await Promise.all(
      clients.map(async (who, index) => ({ who, ...(await m.awarded(who, students[index])) })),
    );
    await Promise.all(clients.map((who) => m.topUp(who, 100_000)));
    // Ten competing requests with different keys for each of ten contracts.
    const attempts = contracts.flatMap(({ who, contractId }) =>
      Array.from({ length: 10 }, () => m.fund(who, contractId)),
    );
    const statuses = (await Promise.all(attempts)).map((response) => response.status);
    expect(statuses.filter((status) => status === 200)).toHaveLength(10);
    expect(statuses.filter((status) => status === 409)).toHaveLength(90);
    for (const who of clients) {
      expect(await m.wallet(who)).toMatchObject({ availablePoisha: 0, lockedPoisha: 100_000 });
    }
  }, 60000);

  it('undoes everything when a step fails halfway', async () => {
    const { contractId } = await m.funded(client, student);
    await m.submit(student, contractId).expect(201);
    await t.db.query(`CREATE FUNCTION test_crash() RETURNS trigger LANGUAGE plpgsql AS
      $$ BEGIN RAISE EXCEPTION 'simulated crash'; END $$`);
    await t.db.query(`CREATE TRIGGER test_crash BEFORE UPDATE ON jobs
      FOR EACH ROW EXECUTE FUNCTION test_crash()`);
    const key = randomUUID();
    const approve = () => m.call(client, 'post', `contracts/${contractId}/approve`, {}, key);
    try {
      await approve().expect(500);
      expect(await m.status(client, contractId)).toBe('IN_REVIEW');
      expect(await m.wallet(student)).toMatchObject({ availablePoisha: 0 });
      expect(await m.wallet(client)).toMatchObject({ lockedPoisha: 100_000 });
    } finally {
      await t.db.query('DROP TRIGGER test_crash ON jobs; DROP FUNCTION test_crash()');
    }
    await approve().expect(200);
    expect(await m.wallet(student)).toMatchObject({ availablePoisha: 90_000 });
  });

  it('protects the ledger in the database itself', async () => {
    await m.topUp(client, 1_000);
    await expect(t.db.query('UPDATE ledger_entries SET amount_poisha = 1')).rejects.toThrow(
      /cannot be changed/,
    );
    await expect(t.db.query('DELETE FROM transactions')).rejects.toThrow();
    await expect(t.db.query('DELETE FROM audit_logs')).rejects.toThrow(/cannot be changed/);
    await expect(
      t.db.transaction(async (manager) => {
        const [row] = await manager.query(
          "INSERT INTO transactions (type, idempotency_key) VALUES ('BAD', 'bad') RETURNING id",
        );
        await manager.query(
          `INSERT INTO ledger_entries (transaction_id, system_account, direction, amount_poisha)
           VALUES ($1, 'PLATFORM_REVENUE', 'DEBIT', 5)`,
          [row.id],
        );
      }),
    ).rejects.toThrow(/not balanced/);
    const ledger = t.app.get(LedgerService);
    const lines = [
      { account: locked(client.id), direction: 'DEBIT' as const, amountPoisha: 1 },
      { account: system('PLATFORM_REVENUE'), direction: 'CREDIT' as const, amountPoisha: 2 },
    ];
    const posting = { type: 'TEST', key: 'x', actor: SYSTEM_ACTOR, lines };
    await expect(t.db.transaction((manager) => ledger.post(manager, posting))).rejects.toThrow(
      /balance/,
    );
    await expect(
      ledger.post(t.db.manager, {
        ...posting,
        lines: [lines[0], { ...lines[1], amountPoisha: 1 }],
      }),
    ).rejects.toThrow(/transaction/);
  });

  it('detects a balance that does not match the ledger', async () => {
    await m.topUp(client, 1_000);
    const change = (amount: number) =>
      t.db.query('UPDATE wallets SET available_poisha = available_poisha + $2 WHERE user_id = $1', [
        client.id,
        amount,
      ]);
    await change(5);
    const report = await m.call(m.admin, 'get', 'admin/reconciliation').expect(200);
    expect(report.body.data.isBalanced).toBe(false);
    expect(report.body.data.mismatches[0].userId).toBe(client.id);
    await change(-5);
  });

  it('reserves, approves and rejects withdrawals with a protected account', async () => {
    await m.topUp(student, 50_000);
    const request = (amountPoisha: number) =>
      m.call(student, 'post', 'withdrawals', {
        amountPoisha,
        provider: 'MOCK_MFS',
        accountNumber: '01000004321',
      });
    await request(500).expect(400);
    await request(60_000).expect(409);
    const first = (await request(20_000).expect(201)).body.data;
    expect(first.account).toBe('•••• 4321');
    expect(await m.wallet(student)).toMatchObject({
      availablePoisha: 30_000,
      lockedPoisha: 20_000,
    });
    const [stored] = await t.db.query(
      'SELECT account_encrypted FROM payout_accounts WHERE user_id = $1',
      [student.id],
    );
    expect(stored.account_encrypted).not.toContain('4321');

    const path = `admin/withdrawals/${first.id}`;
    await m.call(student, 'get', `${path}/account`).expect(403);
    const shown = await m.call(m.admin, 'get', `${path}/account`).expect(200);
    expect(shown.body.data.accountNumber).toBe('01000004321');
    const log = await m
      .call(m.admin, 'get', 'admin/audit-logs?action=PAYOUT_ACCOUNT_VIEWED')
      .expect(200);
    expect(log.body.data[0].entityId).toBe(first.id);
    await m.call(m.admin, 'post', `${path}/approve`).expect(200);
    await m.call(m.admin, 'post', `${path}/approve`).expect(409);

    const second = (await request(30_000).expect(201)).body.data;
    await m
      .call(m.admin, 'post', `admin/withdrawals/${second.id}/reject`, {
        reason: 'The account number is wrong.',
      })
      .expect(200);
    expect(await m.wallet(student)).toMatchObject({ availablePoisha: 30_000, lockedPoisha: 0 });
    const list = await m.call(student, 'get', 'withdrawals').expect(200);
    expect(list.body.data).toHaveLength(2);
    await m.call(student, 'get', 'wallet/ledger?limit=2').expect(200);
  });
});
