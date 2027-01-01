import { Body, Controller, Get, HttpCode, Param, Post, Query, UploadedFiles } from '@nestjs/common';
import { ApiBody, ApiOperation, ApiTags } from '@nestjs/swagger';

import {
  Auth,
  CurrentActor,
  OptionalActor,
  OptionalAuth,
  Staff,
} from '@/common/decorators/auth.decorator';
import { IdempotencyKey, MoneyOperation } from '@/common/decorators/idempotency-key.decorator';
import { Role } from '@/common/enums/role.enum';
import { UserActor } from '@/common/types/actor.type';
import { DISPUTE_REASONS } from '@/database/entities/trust.entities';
import { EVIDENCE_LIMITS, UploadedContent } from '@/files/files.service';
import { AcceptUploads } from '@/files/upload.interceptors';
import { DisputesService } from '@/trust/disputes.service';
import { ModerationService } from '@/trust/moderation.service';
import { ReviewsService } from '@/trust/reviews.service';
import {
  CreateReportDto,
  CreateReviewDto,
  DisputeMessageDto,
  ListDisputesDto,
  ListReportsDto,
  RaiseDisputeDto,
  ReportContentDto,
  ResolveDisputeDto,
  ResolveReportDto,
  ReviewResponseDto,
} from '@/trust/trust.dto';

const evidence = { type: 'array', items: { type: 'string', format: 'binary' } } as const;

@ApiTags('Reviews')
@Controller()
export class ReviewsController {
  constructor(private readonly reviewsService: ReviewsService) {}

  @Post('contracts/:contractId/reviews')
  @Auth(Role.STUDENT, Role.CLIENT)
  @ApiOperation({ summary: 'Review the other party within 14 days of the end of a contract' })
  async create(
    @CurrentActor() actor: UserActor,
    @Param('contractId') id: string,
    @Body() dto: CreateReviewDto,
  ) {
    return { data: await this.reviewsService.create(actor, id, dto) };
  }

  @Get('contracts/:contractId/reviews')
  @OptionalAuth()
  @ApiOperation({ summary: 'List published reviews of a contract' })
  async list(@OptionalActor() actor: UserActor | null, @Param('contractId') id: string) {
    return { data: await this.reviewsService.listForContract(id, actor?.id ?? null) };
  }

  @Post('reviews/:reviewId/response')
  @Auth(Role.STUDENT, Role.CLIENT)
  @HttpCode(204)
  @ApiOperation({ summary: 'Respond once to a review about me' })
  async respond(
    @CurrentActor() actor: UserActor,
    @Param('reviewId') id: string,
    @Body() dto: ReviewResponseDto,
  ) {
    await this.reviewsService.respond(actor, id, dto.response);
  }
}

@ApiTags('Disputes')
@Controller()
export class DisputesController {
  constructor(private readonly disputesService: DisputesService) {}

  @Post('contracts/:contractId/disputes')
  @Auth(Role.STUDENT, Role.CLIENT)
  @AcceptUploads(EVIDENCE_LIMITS)
  @ApiBody({
    schema: {
      type: 'object',
      required: ['reason', 'statement'],
      properties: {
        reason: { type: 'string', enum: [...DISPUTE_REASONS] },
        statement: { type: 'string', minLength: 100 },
        files: evidence,
      },
    },
  })
  @ApiOperation({ summary: 'Raise a dispute and hold the money. The decision will be final' })
  async raise(
    @CurrentActor() actor: UserActor,
    @Param('contractId') id: string,
    @Body() dto: RaiseDisputeDto,
    @UploadedFiles() files: UploadedContent[] = [],
  ) {
    return { data: await this.disputesService.raise(actor, id, dto, files) };
  }

  @Get('admin/disputes')
  @Staff()
  @ApiOperation({ summary: 'List disputes, oldest first' })
  async list(@Query() query: ListDisputesDto) {
    return this.disputesService.list(query, query);
  }

  @Get('disputes/:disputeId')
  @Auth()
  @ApiOperation({ summary: 'View a dispute with its messages and evidence' })
  async get(@CurrentActor() actor: UserActor, @Param('disputeId') id: string) {
    return { data: await this.disputesService.get(actor, id) };
  }

  @Post('disputes/:disputeId/messages')
  @Auth()
  @AcceptUploads(EVIDENCE_LIMITS)
  @ApiBody({
    schema: {
      type: 'object',
      required: ['body'],
      properties: { body: { type: 'string' }, files: evidence },
    },
  })
  @ApiOperation({ summary: 'Add a message or evidence to a dispute' })
  async message(
    @CurrentActor() actor: UserActor,
    @Param('disputeId') id: string,
    @Body() dto: DisputeMessageDto,
    @UploadedFiles() files: UploadedContent[] = [],
  ) {
    return { data: await this.disputesService.addMessage(actor, id, dto.body, files) };
  }

  @Post('admin/disputes/:disputeId/resolve')
  @Auth(Role.ADMIN)
  @HttpCode(200)
  @MoneyOperation()
  @ApiOperation({ summary: 'Decide a dispute: release, refund or split the held money' })
  async resolve(
    @CurrentActor() actor: UserActor,
    @IdempotencyKey() key: string,
    @Param('disputeId') id: string,
    @Body() dto: ResolveDisputeDto,
  ) {
    return { data: await this.disputesService.resolve(actor, key, id, dto) };
  }
}

@ApiTags('Moderation')
@Controller()
export class ModerationController {
  constructor(private readonly moderationService: ModerationService) {}

  @Post('reports')
  @Auth()
  @ApiOperation({ summary: 'Report a job, message, profile or review' })
  async report(@CurrentActor() actor: UserActor, @Body() dto: CreateReportDto) {
    return { data: await this.moderationService.report(actor, dto) };
  }

  @Post('jobs/:jobId/reports')
  @Auth()
  @ApiOperation({ summary: 'Report a job' })
  async reportJob(
    @CurrentActor() actor: UserActor,
    @Param('jobId') targetId: string,
    @Body() dto: ReportContentDto,
  ) {
    const report = { ...dto, targetType: 'JOB' as const, targetId };
    return { data: await this.moderationService.report(actor, report) };
  }

  @Get('admin/reports')
  @Staff()
  @ApiOperation({ summary: 'List the moderation queue, oldest first' })
  async list(@Query() query: ListReportsDto) {
    return this.moderationService.list(query, query);
  }

  @Post('admin/reports/:reportId/hide')
  @Staff()
  @HttpCode(204)
  @ApiOperation({ summary: 'Hide the reported content until a decision' })
  async hide(@CurrentActor() actor: UserActor, @Param('reportId') id: string) {
    await this.moderationService.hide(actor, id);
  }

  @Post('admin/reports/:reportId/resolve')
  @Staff()
  @HttpCode(204)
  @ApiOperation({
    summary: 'Uphold or dismiss a report. Dismissing an automatic check publishes the job',
  })
  async resolve(
    @CurrentActor() actor: UserActor,
    @Param('reportId') id: string,
    @Body() dto: ResolveReportDto,
  ) {
    await this.moderationService.resolve(actor, id, { ...dto, action: dto.action ?? 'NONE' });
  }
}
