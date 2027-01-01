import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';

import { AnalyticsService } from '@/admin/analytics.service';
import { Auth, CurrentActor } from '@/common/decorators/auth.decorator';
import { Role } from '@/common/enums/role.enum';
import { CursorPageQueryDto } from '@/common/pagination/cursor-page';
import { UserActor } from '@/common/types/actor.type';
import {
  DateField,
  IntField,
  NumberField,
  StringField,
  StringListField,
} from '@/common/validators/fields';
import { AuditService } from '@/platform/audit.service';
import { QueueService } from '@/platform/queue.service';
import { NumericSetting, SETTING_LIMITS, Settings } from '@/platform/settings';
import { SettingsService } from '@/platform/settings.service';

class PeriodDto {
  @DateField({ optional: true, example: '2026-12-01' })
  from?: string;

  @DateField({ optional: true, example: '2026-12-31' })
  to?: string;
}

class AuditLogQueryDto extends CursorPageQueryDto {
  @StringField({ max: 20, optional: true, example: 'ADM-01' })
  actorId?: string;

  @StringField({ max: 100, optional: true, example: 'USER_SUSPENDED' })
  action?: string;

  @StringField({ max: 100, optional: true, example: 'user' })
  entityType?: string;

  @StringField({ max: 100, optional: true, example: 'STU-01' })
  entityId?: string;
}

const Setting = (name: NumericSetting) =>
  name === 'platformFeePercent'
    ? NumberField({ ...SETTING_LIMITS[name], optional: true, example: 10 })
    : IntField({ ...SETTING_LIMITS[name], optional: true, example: SETTING_LIMITS[name].min });

class UpdateSettingsDto implements Partial<Settings> {
  @Setting('platformFeePercent') platformFeePercent?: number;
  @Setting('minJobBudgetPoisha') minJobBudgetPoisha?: number;
  @Setting('minWithdrawalPoisha') minWithdrawalPoisha?: number;
  @Setting('autoApprovalDays') autoApprovalDays?: number;
  @Setting('maxRevisions') maxRevisions?: number;
  @Setting('fundingWindowHours') fundingWindowHours?: number;
  @Setting('overdueGraceHours') overdueGraceHours?: number;
  @Setting('disputeResponseDays') disputeResponseDays?: number;
  @Setting('studentContractCap') studentContractCap?: number;
  @Setting('alumniContractCap') alumniContractCap?: number;
  @Setting('maxOpenJobs') maxOpenJobs?: number;
  @Setting('maxLiveBids') maxLiveBids?: number;

  @StringListField({ maxItems: 300, maxLength: 100, optional: true, example: ['take my exam'] })
  prohibitedPhrases?: string[];
}

@ApiTags('Administration')
@Auth(Role.ADMIN)
@Controller('admin')
export class AdminController {
  constructor(
    private readonly analyticsService: AnalyticsService,
    private readonly auditService: AuditService,
    private readonly settingsService: SettingsService,
    private readonly queueService: QueueService,
  ) {}

  @Get('analytics')
  @ApiOperation({ summary: 'Marketplace figures for a date range. The default is 30 days' })
  async analytics(@Query() period: PeriodDto) {
    return { data: await this.analyticsService.getMetrics(period) };
  }

  @Get('analytics/export')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @ApiOperation({ summary: 'Download the same figures as CSV' })
  async export(@Query() period: PeriodDto, @Res() response: Response): Promise<void> {
    const { name, content } = await this.analyticsService.exportCsv(period);
    response.set('Content-Disposition', `attachment; filename="${name}"`).send(content);
  }

  @Get('audit-logs')
  @ApiOperation({ summary: 'Search the permanent record of staff and system actions' })
  async auditLogs(@Query() query: AuditLogQueryDto) {
    return this.auditService.list(query, query);
  }

  @Get('configuration')
  @ApiOperation({ summary: 'View platform settings' })
  async configuration() {
    return { data: await this.settingsService.get() };
  }

  @Patch('configuration')
  @ApiOperation({ summary: 'Change platform settings. Existing contracts keep their terms' })
  async configure(@CurrentActor() actor: UserActor, @Body() dto: UpdateSettingsDto) {
    return { data: await this.settingsService.update(dto, actor) };
  }

  @Get('queue/failed')
  @ApiOperation({ summary: 'List background work that failed three retries' })
  async failed(@Query() page: CursorPageQueryDto) {
    return this.queueService.listFailed(page);
  }

  @Post('queue/failed/:itemId/retry')
  @HttpCode(204)
  @ApiOperation({ summary: 'Try failed background work again' })
  async retry(@Param('itemId') id: string) {
    await this.queueService.retryFailed(id);
  }
}
