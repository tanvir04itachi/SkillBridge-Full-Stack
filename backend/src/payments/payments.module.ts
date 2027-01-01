import { Module } from '@nestjs/common';

import { ContractsModule } from '@/contracts/contracts.module';
import { MockGatewayAdapter } from '@/payments/mock-gateway.adapter';
import { PAYMENT_GATEWAY_PORT } from '@/payments/payment-gateway.port';
import { PaymentsController } from '@/payments/payments.controller';
import { PaymentsService } from '@/payments/payments.service';
import { WalletModule } from '@/wallet/wallet.module';

@Module({
  imports: [ContractsModule, WalletModule],
  controllers: [PaymentsController],
  providers: [
    PaymentsService,
    MockGatewayAdapter,
    { provide: PAYMENT_GATEWAY_PORT, useExisting: MockGatewayAdapter },
  ],
})
export class PaymentsModule {}
