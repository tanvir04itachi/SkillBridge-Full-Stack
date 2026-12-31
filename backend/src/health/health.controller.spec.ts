import { DataSource } from 'typeorm';

import { HealthController } from '@/health/health.controller';

describe('HealthController', () => {
  it('returns a healthy response without requiring a database query', () => {
    const dataSource = { isInitialized: false } as DataSource;
    const controller = new HealthController(dataSource);
    expect(controller.getHealth().data.status).toBe('ok');
  });

  it('returns readiness when the database query succeeds', async () => {
    const dataSource = {
      isInitialized: true,
      query: jest.fn().mockResolvedValue([{ '?column?': 1 }]),
    } as unknown as DataSource;
    const controller = new HealthController(dataSource);
    await expect(controller.getReadiness()).resolves.toEqual({
      data: { status: 'ready', database: 'up' },
    });
  });
});
