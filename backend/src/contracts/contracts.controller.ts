import { Body, Controller, Get, HttpCode, Param, Post, Query, UploadedFiles } from '@nestjs/common';
import { ApiBody, ApiOperation, ApiTags } from '@nestjs/swagger';

import { Auth, CurrentActor } from '@/common/decorators/auth.decorator';
import { IdempotencyKey, MoneyOperation } from '@/common/decorators/idempotency-key.decorator';
import { ReasonDto } from '@/common/dto/reason.dto';
import { Role } from '@/common/enums/role.enum';
import { CursorPageQueryDto } from '@/common/pagination/cursor-page';
import { UserActor } from '@/common/types/actor.type';
import {
  BoolField,
  ConfirmField,
  DateTimeField,
  EnumField,
  IdField,
  StringField,
} from '@/common/validators/fields';
import { ContractsService } from '@/contracts/contracts.service';
import { DeliveryService } from '@/contracts/delivery.service';
import { ContractStatus } from '@/contracts/states';
import { SUBMISSION_LIMITS, UploadedContent } from '@/files/files.service';
import { AcceptUploads } from '@/files/upload.interceptors';

class AwardDto {
  @IdField('BID')
  bidId!: string;
}

class ListContractsDto extends CursorPageQueryDto {
  @EnumField(
    [
      'AWAITING_ESCROW',
      'IN_PROGRESS',
      'OVERDUE',
      'IN_REVIEW',
      'COMPLETED',
      'DISPUTED',
      'CANCELLED',
      'REFUNDED',
      'PART_REFUNDED',
    ],
    { optional: true },
  )
  status?: ContractStatus;
}

class ExtensionDto {
  @DateTimeField()
  requestedDeadline!: string;

  @StringField({ min: 10, max: 1000 })
  reason!: string;
}

class WithdrawContractDto {
  @ConfirmField('The client is refunded in full, and your profile shows this withdrawal.')
  confirm!: true;
}

class SubmitWorkDto {
  @StringField({ min: 10, max: 5000 })
  message!: string;
}

class RevisionDto {
  @StringField({ min: 30, max: 3000, description: 'At least 30 characters.' })
  explanation!: string;
}

class ApproveWorkDto {
  @BoolField({
    optional: true,
    description: 'Lets the student show the title of this work on their public profile.',
  })
  portfolioConsent?: boolean;
}

@ApiTags('Contracts and delivery')
@Auth()
@Controller()
export class ContractsController {
  constructor(
    private readonly contractsService: ContractsService,
    private readonly deliveryService: DeliveryService,
  ) {}

  @Post('jobs/:jobId/award')
  @Auth(Role.CLIENT)
  @ApiOperation({ summary: 'Award one bid and create the contract' })
  async award(@CurrentActor() actor: UserActor, @Param('jobId') id: string, @Body() dto: AwardDto) {
    return { data: await this.contractsService.award(actor, id, dto.bidId) };
  }

  @Get('contracts')
  @ApiOperation({ summary: 'List my contracts, or all of them as staff' })
  async list(@CurrentActor() actor: UserActor, @Query() query: ListContractsDto) {
    return this.contractsService.list(actor, query.status, query);
  }

  @Get('contracts/:contractId')
  @ApiOperation({ summary: 'View a contract with its requests and history' })
  async get(@CurrentActor() actor: UserActor, @Param('contractId') id: string) {
    return { data: await this.contractsService.get(actor, id) };
  }

  @Get('contracts/:contractId/escrow')
  @ApiOperation({ summary: 'View the money held for a contract' })
  async escrow(@CurrentActor() actor: UserActor, @Param('contractId') id: string) {
    return { data: await this.contractsService.getEscrow(actor, id) };
  }

  @Post('contracts/:contractId/extensions')
  @Auth(Role.STUDENT)
  @ApiOperation({ summary: 'Ask for a later deadline. Two extensions can be approved' })
  async extend(
    @CurrentActor() actor: UserActor,
    @Param('contractId') id: string,
    @Body() dto: ExtensionDto,
  ) {
    return { data: await this.deliveryService.requestExtension(actor, id, dto) };
  }

  @Post('contracts/:contractId/extensions/:extensionId/approve')
  @Auth(Role.CLIENT)
  @HttpCode(200)
  @ApiOperation({ summary: 'Approve a later deadline' })
  async approveExtension(
    @CurrentActor() actor: UserActor,
    @Param('contractId') id: string,
    @Param('extensionId') extensionId: string,
  ) {
    return { data: await this.deliveryService.answerExtension(actor, id, extensionId, true) };
  }

  @Post('contracts/:contractId/extensions/:extensionId/reject')
  @Auth(Role.CLIENT)
  @HttpCode(200)
  @ApiOperation({ summary: 'Refuse a later deadline' })
  async rejectExtension(
    @CurrentActor() actor: UserActor,
    @Param('contractId') id: string,
    @Param('extensionId') extensionId: string,
  ) {
    return { data: await this.deliveryService.answerExtension(actor, id, extensionId, false) };
  }

  @Post('contracts/:contractId/cancel')
  @Auth(Role.STUDENT, Role.CLIENT)
  @HttpCode(200)
  @MoneyOperation()
  @ApiOperation({ summary: 'Cancel before funding, or an overdue contract after the grace period' })
  async cancel(
    @CurrentActor() actor: UserActor,
    @IdempotencyKey() key: string,
    @Param('contractId') id: string,
  ) {
    return { data: await this.contractsService.cancel(actor, key, id) };
  }

  @Post('contracts/:contractId/cancellation-requests')
  @Auth(Role.CLIENT)
  @ApiOperation({ summary: 'Ask the student to agree to cancel a funded contract' })
  async requestCancellation(
    @CurrentActor() actor: UserActor,
    @Param('contractId') id: string,
    @Body() dto: ReasonDto,
  ) {
    return { data: await this.contractsService.requestCancellation(actor, id, dto.reason) };
  }

  @Post('contracts/:contractId/cancellation-requests/:requestId/accept')
  @Auth(Role.STUDENT)
  @HttpCode(200)
  @MoneyOperation()
  @ApiOperation({ summary: 'Agree to cancel. The client is refunded in full' })
  async acceptCancellation(
    @CurrentActor() actor: UserActor,
    @IdempotencyKey() key: string,
    @Param('contractId') id: string,
    @Param('requestId') requestId: string,
  ) {
    const data = await this.contractsService.answerCancellation(actor, key, id, requestId, true);
    return { data };
  }

  @Post('contracts/:contractId/cancellation-requests/:requestId/decline')
  @Auth(Role.STUDENT)
  @HttpCode(200)
  @MoneyOperation()
  @ApiOperation({ summary: 'Decline to cancel. The contract continues' })
  async declineCancellation(
    @CurrentActor() actor: UserActor,
    @IdempotencyKey() key: string,
    @Param('contractId') id: string,
    @Param('requestId') requestId: string,
  ) {
    const data = await this.contractsService.answerCancellation(actor, key, id, requestId, false);
    return { data };
  }

  @Post('contracts/:contractId/withdraw')
  @Auth(Role.STUDENT)
  @HttpCode(200)
  @MoneyOperation()
  @ApiOperation({ summary: 'Leave a funded contract. The client is refunded in full' })
  async withdraw(
    @CurrentActor() actor: UserActor,
    @IdempotencyKey() key: string,
    @Param('contractId') id: string,
    @Body() _dto: WithdrawContractDto,
  ) {
    return { data: await this.contractsService.withdraw(actor, key, id) };
  }

  @Get('contracts/:contractId/submissions')
  @ApiOperation({ summary: 'List every submitted version, newest first' })
  async submissions(@CurrentActor() actor: UserActor, @Param('contractId') id: string) {
    return { data: await this.deliveryService.listSubmissions(actor, id) };
  }

  @Post('contracts/:contractId/submissions')
  @Auth(Role.STUDENT)
  @AcceptUploads(SUBMISSION_LIMITS)
  @ApiBody({
    schema: {
      type: 'object',
      required: ['message'],
      properties: {
        message: { type: 'string', minLength: 10 },
        files: { type: 'array', items: { type: 'string', format: 'binary' } },
      },
    },
  })
  @ApiOperation({ summary: 'Submit work with up to ten files, 100 MB in total' })
  async submit(
    @CurrentActor() actor: UserActor,
    @Param('contractId') id: string,
    @Body() dto: SubmitWorkDto,
    @UploadedFiles() files: UploadedContent[] = [],
  ) {
    return { data: await this.deliveryService.submit(actor, id, dto.message, files) };
  }

  @Get('submissions/:submissionId')
  @ApiOperation({ summary: 'View one submission' })
  async submission(@CurrentActor() actor: UserActor, @Param('submissionId') id: string) {
    return { data: await this.deliveryService.getSubmission(actor, id) };
  }

  @Post('submissions/:submissionId/revision-request')
  @Auth(Role.CLIENT)
  @ApiOperation({ summary: 'Ask for changes to the latest submission' })
  async requestRevision(
    @CurrentActor() actor: UserActor,
    @Param('submissionId') id: string,
    @Body() dto: RevisionDto,
  ) {
    return { data: await this.deliveryService.requestRevision(actor, id, dto.explanation) };
  }

  @Post('contracts/:contractId/approve')
  @Auth(Role.CLIENT)
  @HttpCode(200)
  @MoneyOperation()
  @ApiOperation({ summary: 'Approve the work and release the payment, less the platform fee' })
  async approve(
    @CurrentActor() actor: UserActor,
    @IdempotencyKey() key: string,
    @Param('contractId') id: string,
    @Body() dto: ApproveWorkDto,
  ) {
    const consent = dto.portfolioConsent ?? false;
    return { data: await this.deliveryService.approve(actor, key, id, consent) };
  }

  @Post('contracts/:contractId/auto-approve')
  @Auth(Role.ADMIN)
  @HttpCode(200)
  @ApiOperation({ summary: 'Run automatic approval now for a contract whose review period ended' })
  async autoApprove(@CurrentActor() actor: UserActor, @Param('contractId') id: string) {
    await this.deliveryService.autoApprove(id, actor);
    return { data: await this.contractsService.get(actor, id) };
  }
}
