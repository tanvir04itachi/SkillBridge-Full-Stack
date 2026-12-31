import { startTestApp, TestApp } from './test-app';

describe('Authentication rate limit', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await startTestApp(5);
  }, 60000);
  afterAll(async () => t?.close());

  it('allows five attempts a minute on an endpoint, then answers 429', async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 6; i += 1) {
      const response = await t
        .api()
        .post('/api/v1/auth/login')
        .send({ email: `user${i}@test.demo`, password: 'WrongPass!1' });
      statuses.push(response.status);
    }
    expect(statuses).toEqual([401, 401, 401, 401, 401, 429]);
  });
});
