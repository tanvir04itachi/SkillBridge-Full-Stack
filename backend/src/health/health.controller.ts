import { Controller, Get, HttpException, HttpStatus } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { DataSource } from 'typeorm';

import { QueueService } from '@/platform/queue.service';

@Controller('health')
@ApiTags('System')
export class HealthController {
  constructor(
    private readonly dataSource: DataSource,
    private readonly queueService: QueueService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Check whether the API process is running' })
  @ApiResponse({
    status: 200,
    description: 'API is running.',
    schema: {
      example: {
        data: {
          status: 'ok',
          service: 'skillbridge-backend',
          timestamp: '2026-09-18T08:00:00.000Z',
        },
      },
    },
  })
  getHealth() {
    return {
      data: {
        status: 'ok',
        service: 'skillbridge-backend',
        timestamp: new Date().toISOString(),
      },
    };
  }

  @Get('readiness')
  @ApiOperation({ summary: 'Check the database and the background queue' })
  @ApiResponse({
    status: 200,
    description: 'Database is reachable.',
    schema: {
      example: { data: { status: 'ready', database: 'up', queue: { pending: 0, dead: 0 } } },
    },
  })
  @ApiResponse({
    status: 503,
    description: 'Database is unavailable.',
    schema: {
      example: {
        type: 'https://skillbridge.local/problems/not-ready',
        title: 'Service not ready',
        status: 503,
        detail: 'The database is not ready.',
      },
    },
  })
  async getReadiness() {
    try {
      if (!this.dataSource.isInitialized) {
        throw new Error('Database is not initialized.');
      }
      await this.dataSource.query('SELECT 1');
      const queue = await this.queueService.depth();
      return { data: { status: 'ready', database: 'up', queue } };
    } catch {
      throw new HttpException(
        {
          type: 'https://skillbridge.local/problems/not-ready',
          title: 'Service not ready',
          status: HttpStatus.SERVICE_UNAVAILABLE,
          detail: 'The database is not ready.',
        },
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
  }
}
