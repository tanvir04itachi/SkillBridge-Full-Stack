export const PAYMENT_GATEWAY_PORT = Symbol('PAYMENT_GATEWAY_PORT');

export type GatewayOutcome = 'SUCCESS' | 'FAILURE' | 'TIMEOUT';

export interface GatewayPayment {
  paymentId: string;
  amountPoisha: number;
}

/** A signed message, exactly as a provider would send it to the webhook endpoint. */
export interface SignedEvent {
  body: string;
  signature: string;
}

/** The only way the application talks to a payment provider (FR-23). */
export interface PaymentGatewayPort {
  /** Registers a payment and returns the provider's reference for it. */
  create(payment: GatewayPayment): Promise<{ reference: string }>;
  /** Address where the payer completes the payment. */
  checkoutUrl(payment: GatewayPayment): string;
  /** Finishes a checkout with a chosen result. Only a simulator can do this. */
  execute(payment: GatewayPayment, outcome: GatewayOutcome): Promise<SignedEvent>;
  /** Checks that a webhook really came from the provider and is recent. */
  verify(event: SignedEvent): boolean;
}
