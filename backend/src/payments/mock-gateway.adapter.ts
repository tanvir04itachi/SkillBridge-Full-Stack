import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';

import { MINUTE_MS } from '@/common/utils/dates';
import {
  GatewayOutcome,
  GatewayPayment,
  PaymentGatewayPort,
  SignedEvent,
} from '@/payments/payment-gateway.port';

const MAX_AGE_MS = 5 * MINUTE_MS;
const EVENT_TYPES: Record<GatewayOutcome, string> = {
  SUCCESS: 'payment.succeeded',
  FAILURE: 'payment.failed',
  TIMEOUT: 'payment.timed_out',
};
const REASONS: Partial<Record<GatewayOutcome, string>> = {
  FAILURE: 'The simulated provider declined the payment.',
  TIMEOUT: 'The simulated provider did not answer in time.',
};

/** Simulated provider. It never contacts a real service and never moves real money (BR-04). */
@Injectable()
export class MockGatewayAdapter implements PaymentGatewayPort {
  private readonly secret: string;
  private readonly origin: string;

  constructor(configService: ConfigService) {
    this.secret = configService.getOrThrow<string>('payments.webhookSecret');
    this.origin = configService.getOrThrow<string>('frontendOrigin');
  }

  async create(_payment: GatewayPayment): Promise<{ reference: string }> {
    return { reference: `MOCK-${randomUUID()}` };
  }

  checkoutUrl(payment: GatewayPayment): string {
    return `${this.origin}/mock-checkout/${payment.paymentId}`;
  }

  async execute(payment: GatewayPayment, outcome: GatewayOutcome): Promise<SignedEvent> {
    const body = JSON.stringify({
      eventId: `evt_${randomUUID()}`,
      type: EVENT_TYPES[outcome],
      paymentId: payment.paymentId,
      amountPoisha: payment.amountPoisha,
      reason: REASONS[outcome] ?? null,
    });
    const time = Date.now();
    return { body, signature: `t=${time},v1=${this.sign(time, body)}` };
  }

  verify({ body, signature }: SignedEvent): boolean {
    const match = /^t=(\d{13}),v1=([0-9a-f]{64})$/.exec(signature);
    if (!match) return false;
    const time = Number(match[1]);
    const expected = Buffer.from(this.sign(time, body));
    return (
      timingSafeEqual(expected, Buffer.from(match[2])) && Math.abs(Date.now() - time) <= MAX_AGE_MS
    );
  }

  private sign(time: number, body: string): string {
    return createHmac('sha256', this.secret).update(`${time}.${body}`).digest('hex');
  }
}
