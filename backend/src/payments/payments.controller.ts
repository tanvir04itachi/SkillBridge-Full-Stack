import {
  Body,
  Controller,
  Headers,
  HttpCode,
  NotFoundException,
  Param,
  Post,
  RawBodyRequest,
  Req,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';

import { Auth, CurrentActor } from '@/common/decorators/auth.decorator';
import { IdempotencyKey, MoneyOperation } from '@/common/decorators/idempotency-key.decorator';
import { Role } from '@/common/enums/role.enum';
import { UserActor } from '@/common/types/actor.type';
import { EnumField } from '@/common/validators/fields';
import { GatewayOutcome } from '@/payments/payment-gateway.port';
import { PaymentsService } from '@/payments/payments.service';

class FundEscrowDto {
  @EnumField(['MOCK_WALLET'], { example: 'MOCK_WALLET' })
  paymentMethod!: string;

  @EnumField(['SUCCESS', 'FAILURE', 'TIMEOUT'], {
    optional: true,
    description:
      'Demo shortcut: finishes the simulated checkout at once. Without it, complete the payment ' +
      'through /payments/mock. Ignored when the wallet balance is enough.',
  })
  outcome?: GatewayOutcome;
}

@ApiTags('Payments (simulated)')
@Controller()
export class PaymentsController {
  constructor(
    private readonly paymentsService: PaymentsService,
    private readonly configService: ConfigService,
  ) {}

  @Post('contracts/:contractId/escrow/fund')
  @Auth(Role.CLIENT)
  @HttpCode(200)
  @MoneyOperation()
  @ApiOperation({ summary: 'Hold the full contract amount. No fee is added' })
  async fund(
    @CurrentActor() actor: UserActor,
    @IdempotencyKey() key: string,
    @Param('contractId') id: string,
    @Body() dto: FundEscrowDto,
  ) {
    if (dto.outcome) this.assertDemo();
    return { data: await this.paymentsService.fund(actor, key, id, dto.outcome) };
  }

  @Post('payments/webhook')
  @HttpCode(200)
  @ApiOperation({ summary: 'Receive a signed gateway event. Repeated events are ignored' })
  async webhook(
    @Req() request: RawBodyRequest<Request>,
    @Headers('x-gateway-signature') signature = '',
  ) {
    const body = request.rawBody?.toString('utf8') ?? '';
    return { data: await this.paymentsService.handleWebhook({ body, signature }) };
  }

  @Post('payments/mock/:paymentId/complete')
  @Auth(Role.CLIENT)
  @HttpCode(200)
  @ApiOperation({ summary: 'Complete the simulated checkout' })
  async complete(@CurrentActor() actor: UserActor, @Param('paymentId') id: string) {
    return this.finish(actor, id, 'SUCCESS');
  }

  @Post('payments/mock/:paymentId/fail')
  @Auth(Role.CLIENT)
  @HttpCode(200)
  @ApiOperation({ summary: 'Make the simulated payment fail' })
  async fail(@CurrentActor() actor: UserActor, @Param('paymentId') id: string) {
    return this.finish(actor, id, 'FAILURE');
  }

  @Post('payments/mock/:paymentId/timeout')
  @Auth(Role.CLIENT)
  @HttpCode(200)
  @ApiOperation({ summary: 'Make the simulated payment time out' })
  async timeout(@CurrentActor() actor: UserActor, @Param('paymentId') id: string) {
    return this.finish(actor, id, 'TIMEOUT');
  }

  private async finish(actor: UserActor, paymentId: string, outcome: GatewayOutcome) {
    this.assertDemo();
    return { data: await this.paymentsService.completeCheckout(actor, paymentId, outcome) };
  }

  private assertDemo(): void {
    if (this.configService.get<string>('nodeEnv') === 'production') throw new NotFoundException();
  }
}
