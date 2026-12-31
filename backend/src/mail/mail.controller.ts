import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';

import { Role } from '@/common/enums/role.enum';
import { Roles } from '@/common/decorators/roles.decorator';
import { JwtAuthGuard } from '@/common/guards/jwt-auth.guard';
import { RolesGuard } from '@/common/guards/roles.guard';
import { MailService } from '@/mail/mail.service';

@ApiTags('Development Mail')
@ApiBearerAuth('access-token')
@Controller('dev/mail-inbox')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN)
export class MailController {
  constructor(private readonly mailService: MailService) {}

  @Get()
  @ApiOperation({ summary: 'View simulated or sent email messages as an administrator' })
  @ApiQuery({
    name: 'limit',
    required: false,
    example: 20,
    description: 'Number of messages to return, capped at 100.',
  })
  @ApiResponse({
    status: 200,
    description: 'Development email inbox.',
    schema: {
      example: {
        data: [
          {
            id: 'EML-01',
            recipientEmail: 'new.student@aiub.demo',
            subject: 'Confirm your SkillBridge demo account',
            template: 'account-confirmation',
            body: 'Open this demo link: http://localhost:3000/confirm-email?token=demo-token',
            createdAt: '2026-09-18T08:00:00.000Z',
          },
        ],
      },
    },
  })
  async list(@Query('limit') limit?: string) {
    return { data: await this.mailService.listInbox(Number(limit ?? 100)) };
  }
}
