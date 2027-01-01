import { DataSource } from 'typeorm';

import { HealthController } from '@/health/health.controller';
import { QueueService } from '@/platform/queue.service';

const queue = {
  depth: jest.fn().mockResolvedValue({ pending: 2, dead: 0 }),
} as unknown as QueueService;

describe('HealthController', () => {
  it('returns a healthy response without requiring a database query', () => {
    const dataSource = { isInitialized: false } as DataSource;
    const controller = new HealthController(dataSource, queue);
    expect(controller.getHealth().data.status).toBe('ok');
  });

  it('returns readiness when the database query succeeds', async () => {
    const dataSource = {
      isInitialized: true,
      query: jest.fn().mockResolvedValue([{ '?column?': 1 }]),
    } as unknown as DataSource;
    const controller = new HealthController(dataSource, queue);
    await expect(controller.getReadiness()).resolves.toEqual({
      data: { status: 'ready', database: 'up', queue: { pending: 2, dead: 0 } },
    });
  });
});
