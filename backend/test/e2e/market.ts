import { randomUUID } from 'node:crypto';

import { Role } from '@/common/enums/role.enum';
import { UserStatus } from '@/common/enums/user-status.enum';
import { User } from '@/database/entities/user.entity';

import { TestApp } from './test-app';

export const DAY = 24 * 60 * 60 * 1000;
export const inDays = (days: number): string => new Date(Date.now() + days * DAY).toISOString();
export const LONG =
  'A clear text that is long enough for every field which needs at least one hundred characters to be accepted.';

export interface Person extends User {
  token: string;
}

type Method = 'get' | 'post' | 'patch' | 'delete';

/** Short ways to reach any state of the marketplace through the real API. */
export async function createMarket(t: TestApp) {
  let counter = 0;
  const person = async (role: Role): Promise<Person> => {
    counter += 1;
    const user = await t.addUser(role, UserStatus.ACTIVE, `${role.toLowerCase()}${counter}@m.demo`);
    return { ...user, token: await t.tokenFor(user.email) };
  };
  const call = (who: Person | null, method: Method, path: string, body?: object, key?: string) => {
    let request = t.api()[method](`/api/v1/${path}`);
    if (who) request = request.set('Authorization', `Bearer ${who.token}`);
    if (method !== 'get') request = request.set('Idempotency-Key', key ?? randomUUID());
    return body ? request.send(body) : request;
  };

  const admin = await person(Role.ADMIN);
  const category = await call(admin, 'post', 'admin/skill-categories', { name: 'Design' }).expect(
    201,
  );
  const categoryId = category.body.data.id as string;
  const skillIds: string[] = [];
  for (const name of ['Figma', 'Illustrator', 'Python']) {
    const skill = await call(admin, 'post', 'admin/skills', { name, categoryId }).expect(201);
    skillIds.push(skill.body.data.id as string);
  }

  const jobBody = (change: object = {}) => ({
    title: 'Design a poster for a book fair',
    description: 'We need a colourful poster for our yearly book fair in Dhaka, ready to print.',
    categoryId,
    skills: [{ skillId: skillIds[0], weight: 3 }],
    budgetMinPoisha: 50_000,
    budgetMaxPoisha: 200_000,
    deadlineAt: inDays(30),
    ...change,
  });
  const draft = async (client: Person, change: object = {}): Promise<string> =>
    (await call(client, 'post', 'jobs', jobBody(change)).expect(201)).body.data.id;
  const publish = (client: Person, id: string) =>
    call(client, 'post', `jobs/${id}/publish`, { academicIntegrityConfirmed: true });
  const openJob = async (client: Person, change: object = {}): Promise<string> => {
    const id = await draft(client, change);
    await publish(client, id).expect(200);
    return id;
  };
  const bidBody = { amountPoisha: 100_000, deliveryDays: 5, proposal: LONG };
  const bid = async (student: Person, jobId: string, change: object = {}): Promise<string> =>
    (await call(student, 'post', `jobs/${jobId}/bids`, { ...bidBody, ...change }).expect(201)).body
      .data.id;
  const topUp = (user: User, amountPoisha: number) =>
    call(admin, 'post', 'wallet/mock-top-up', { userId: user.id, amountPoisha }).expect(200);
  const fund = (client: Person, contractId: string, body: object = {}, key?: string) =>
    call(
      client,
      'post',
      `contracts/${contractId}/escrow/fund`,
      { paymentMethod: 'MOCK_WALLET', ...body },
      key,
    );

  const awarded = async (client: Person, student: Person, change: object = {}) => {
    const jobId = await openJob(client);
    const bidId = await bid(student, jobId, change);
    const response = await call(client, 'post', `jobs/${jobId}/award`, { bidId }).expect(201);
    return { jobId, bidId, contractId: response.body.data.id as string };
  };
  const funded = async (client: Person, student: Person, change: object = {}) => {
    const ids = await awarded(client, student, change);
    await fund(client, ids.contractId, { outcome: 'SUCCESS' }).expect(200);
    return ids;
  };
  const submit = (student: Person, contractId: string) =>
    t
      .api()
      .post(`/api/v1/contracts/${contractId}/submissions`)
      .set('Authorization', `Bearer ${student.token}`)
      .field('message', 'Here is the finished work.')
      .attach('files', Buffer.from('plain text result'), 'result.txt');
  const completed = async (client: Person, student: Person) => {
    const ids = await funded(client, student);
    await submit(student, ids.contractId).expect(201);
    await call(client, 'post', `contracts/${ids.contractId}/approve`, {}).expect(200);
    return ids;
  };
  const status = async (who: Person, contractId: string): Promise<string> =>
    (await call(who, 'get', `contracts/${contractId}`).expect(200)).body.data.status;
  const wallet = async (who: Person) =>
    (await call(who, 'get', 'wallet').expect(200)).body.data as {
      availablePoisha: number;
      lockedPoisha: number;
    };
  /** Every test that moves money ends by proving that the books still balance. */
  const expectBalanced = async () => {
    const report = (await call(admin, 'get', 'admin/reconciliation').expect(200)).body.data;
    expect(report).toMatchObject({ isBalanced: true, mismatches: [] });
  };
  const notices = async (who: Person): Promise<string[]> => {
    await t.drain();
    const list = await call(who, 'get', 'notifications?limit=100').expect(200);
    return list.body.data.map((item: { type: string }) => item.type);
  };

  return {
    admin,
    categoryId,
    skillIds,
    jobBody,
    bidBody,
    person,
    call,
    draft,
    publish,
    openJob,
    bid,
    topUp,
    fund,
    awarded,
    funded,
    submit,
    completed,
    status,
    wallet,
    expectBalanced,
    notices,
  };
}

export type Market = Awaited<ReturnType<typeof createMarket>>;
