import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';

import { UniversitiesService } from '@/universities/universities.service';

@ApiTags('Universities')
@Controller('universities')
export class UniversitiesController {
  constructor(private readonly universitiesService: UniversitiesService) {}

  @Get()
  @ApiOperation({ summary: 'List the fake universities available for demo verification' })
  @ApiResponse({
    status: 200,
    description: 'Active demo universities.',
    schema: {
      example: {
        data: [
          {
            id: 'UNI-01',
            name: 'American International University-Bangladesh (Demo)',
            domains: ['aiub.demo'],
            isActive: true,
            createdAt: '2026-09-18T08:00:00.000Z',
            updatedAt: '2026-09-18T08:00:00.000Z',
          },
          {
            id: 'UNI-02',
            name: 'SkillBridge Institute of Technology (Demo)',
            domains: ['sbit.demo'],
            isActive: true,
            createdAt: '2026-09-18T08:00:00.000Z',
            updatedAt: '2026-09-18T08:00:00.000Z',
          },
        ],
      },
    },
  })
  async list() {
    return { data: await this.universitiesService.listActive() };
  }
}
