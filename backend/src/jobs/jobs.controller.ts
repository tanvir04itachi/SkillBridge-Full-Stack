import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  UploadedFiles,
} from '@nestjs/common';
import { ApiBody, ApiOperation, ApiTags } from '@nestjs/swagger';

import {
  Auth,
  CurrentActor,
  OptionalActor,
  OptionalAuth,
} from '@/common/decorators/auth.decorator';
import { Role } from '@/common/enums/role.enum';
import { CursorPageQueryDto } from '@/common/pagination/cursor-page';
import { UserActor } from '@/common/types/actor.type';
import { ATTACHMENT_LIMITS, UploadedContent } from '@/files/files.service';
import { AcceptUploads } from '@/files/upload.interceptors';
import { BidsService } from '@/jobs/bids.service';
import {
  CreateBidDto,
  CreateJobDto,
  InviteStudentDto,
  LimitDto,
  ListOwnJobsDto,
  PublishJobDto,
  SearchJobsDto,
  UpdateJobDto,
} from '@/jobs/jobs.dto';
import { JobsService } from '@/jobs/jobs.service';
import { MatchingService } from '@/jobs/matching.service';

@ApiTags('Jobs')
@Controller()
export class JobsController {
  constructor(
    private readonly jobsService: JobsService,
    private readonly matchingService: MatchingService,
  ) {}

  @Post('jobs')
  @Auth(Role.CLIENT)
  @ApiOperation({ summary: 'Create a draft. Only the title is required at this point' })
  async create(@CurrentActor() actor: UserActor, @Body() dto: CreateJobDto) {
    return { data: await this.jobsService.create(actor, dto) };
  }

  @Get('jobs')
  @OptionalAuth()
  @ApiOperation({ summary: 'Search open jobs' })
  async search(@OptionalActor() actor: UserActor | null, @Query() filter: SearchJobsDto) {
    return filter.sort === 'match_score'
      ? this.matchingService.searchByScore(actor, filter)
      : this.jobsService.search(filter);
  }

  @Get('me/jobs')
  @Auth(Role.CLIENT)
  @ApiOperation({ summary: 'List my jobs, including drafts' })
  async own(@CurrentActor() actor: UserActor, @Query() query: ListOwnJobsDto) {
    return this.jobsService.listOwn(actor.id, query.status, query);
  }

  @Get('me/recommended-jobs')
  @Auth(Role.STUDENT)
  @ApiOperation({ summary: 'List open jobs that fit my profile, with reasons' })
  async recommended(@CurrentActor() actor: UserActor, @Query() { limit }: LimitDto) {
    return this.matchingService.recommendJobs(actor, limit);
  }

  @Get('jobs/:jobId')
  @OptionalAuth()
  @ApiOperation({ summary: 'View a job' })
  async get(@OptionalActor() actor: UserActor | null, @Param('jobId') id: string) {
    return { data: await this.jobsService.get(id, actor) };
  }

  @Patch('jobs/:jobId')
  @Auth(Role.CLIENT)
  @ApiOperation({ summary: 'Edit a draft, or an open job that has no bids' })
  async update(
    @CurrentActor() actor: UserActor,
    @Param('jobId') id: string,
    @Body() dto: UpdateJobDto,
  ) {
    return { data: await this.jobsService.update(actor, id, dto) };
  }

  @Post('jobs/:jobId/attachments')
  @Auth(Role.CLIENT)
  @AcceptUploads(ATTACHMENT_LIMITS)
  @ApiBody({
    schema: {
      type: 'object',
      properties: { files: { type: 'array', items: { type: 'string', format: 'binary' } } },
    },
  })
  @ApiOperation({ summary: 'Attach a file of up to 20 MB. A job can have five' })
  async attach(
    @CurrentActor() actor: UserActor,
    @Param('jobId') id: string,
    @UploadedFiles() files: UploadedContent[] = [],
  ) {
    return { data: await this.jobsService.addAttachment(actor, id, files) };
  }

  @Post('jobs/:jobId/publish')
  @Auth(Role.CLIENT)
  @HttpCode(200)
  @ApiOperation({
    summary: 'Publish a draft. moderationStatus is PENDING when a moderator must check it first',
  })
  async publish(
    @CurrentActor() actor: UserActor,
    @Param('jobId') id: string,
    @Body() _dto: PublishJobDto,
  ) {
    return { data: await this.jobsService.publish(actor, id) };
  }

  @Post('jobs/:jobId/close-bidding')
  @Auth(Role.CLIENT)
  @HttpCode(200)
  @ApiOperation({ summary: 'Stop accepting bids' })
  async closeBidding(@CurrentActor() actor: UserActor, @Param('jobId') id: string) {
    return { data: await this.jobsService.closeBidding(actor, id) };
  }

  @Post('jobs/:jobId/cancel')
  @Auth(Role.CLIENT)
  @HttpCode(200)
  @ApiOperation({ summary: 'Cancel a job that has no contract' })
  async cancel(@CurrentActor() actor: UserActor, @Param('jobId') id: string) {
    return { data: await this.jobsService.cancel(actor, id) };
  }

  @Get('jobs/:jobId/recommended-students')
  @Auth(Role.CLIENT)
  @ApiOperation({ summary: 'List students who fit my open job, with reasons' })
  async recommendedStudents(
    @CurrentActor() actor: UserActor,
    @Param('jobId') id: string,
    @Query() { limit }: LimitDto,
  ) {
    return this.matchingService.recommendStudents(actor, id, limit);
  }

  @Post('jobs/:jobId/invitations')
  @Auth(Role.CLIENT)
  @ApiOperation({ summary: 'Invite a student to bid, once for each job' })
  async invite(
    @CurrentActor() actor: UserActor,
    @Param('jobId') id: string,
    @Body() dto: InviteStudentDto,
  ) {
    return { data: await this.matchingService.invite(actor, id, dto.studentId) };
  }
}

@ApiTags('Bids')
@Controller()
export class BidsController {
  constructor(private readonly bidsService: BidsService) {}

  @Post('jobs/:jobId/bids')
  @Auth(Role.STUDENT)
  @ApiOperation({ summary: 'Bid on an open job' })
  async create(
    @CurrentActor() actor: UserActor,
    @Param('jobId') id: string,
    @Body() dto: CreateBidDto,
  ) {
    return { data: await this.bidsService.create(actor, id, dto) };
  }

  @Get('jobs/:jobId/bids')
  @Auth(Role.CLIENT)
  @ApiOperation({ summary: 'Compare the bids on my job' })
  async forJob(
    @CurrentActor() actor: UserActor,
    @Param('jobId') id: string,
    @Query() page: CursorPageQueryDto,
  ) {
    return this.bidsService.listForJob(actor, id, page);
  }

  @Get('me/bids')
  @Auth(Role.STUDENT)
  @ApiOperation({ summary: 'List my bids' })
  async own(@CurrentActor() actor: UserActor, @Query() page: CursorPageQueryDto) {
    return this.bidsService.listOwn(actor.id, page);
  }

  @Get('bids/:bidId')
  @Auth()
  @ApiOperation({ summary: 'View a bid that I made or received' })
  async get(@CurrentActor() actor: UserActor, @Param('bidId') id: string) {
    return { data: await this.bidsService.get(actor, id) };
  }

  @Delete('bids/:bidId')
  @Auth(Role.STUDENT)
  @HttpCode(204)
  @ApiOperation({ summary: 'Withdraw my active or standby bid' })
  async withdraw(@CurrentActor() actor: UserActor, @Param('bidId') id: string) {
    await this.bidsService.withdraw(actor, id);
  }
}
