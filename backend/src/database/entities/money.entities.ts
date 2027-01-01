import { Entity } from 'typeorm';

import { Bool, CreatedAt, Money, SerialId, Text, Timestamp } from '@/database/columns';
import { EscrowStatus } from '@/contracts/states';

export type SystemAccountCode = 'PLATFORM_REVENUE' | 'GATEWAY_CLEARING';
export type LedgerBucket = 'AVAILABLE' | 'LOCKED';
export type LedgerDirection = 'DEBIT' | 'CREDIT';

@Entity('wallets')
export class Wallet {
  @SerialId('WAL', 'wallet') id!: string;
  @Text() userId!: string;
  @Text({ default: 'BDT' }) currency!: string;
  @Money({ default: 0 }) availablePoisha!: number;
  @Money({ default: 0 }) lockedPoisha!: number;
  @CreatedAt() createdAt!: Date;
}

@Entity('transactions')
export class LedgerTransaction {
  @SerialId('TXN', 'transaction') id!: string;
  @Text() type!: string;
  /** Names the business event, so the same event can never be posted twice. */
  @Text() idempotencyKey!: string;
  @Text({ nullable: true }) contractId!: string | null;
  @Text({ nullable: true }) actorId!: string | null;
  @CreatedAt() createdAt!: Date;
}

@Entity('ledger_entries')
export class LedgerEntry {
  @SerialId('LED', 'ledger_entry') id!: string;
  @Text() transactionId!: string;
  @Text({ nullable: true }) walletId!: string | null;
  @Text({ nullable: true }) systemAccount!: SystemAccountCode | null;
  @Text({ nullable: true }) bucket!: LedgerBucket | null;
  @Text() direction!: LedgerDirection;
  @Money() amountPoisha!: number;
  @CreatedAt() createdAt!: Date;
}

@Entity('escrows')
export class Escrow {
  @SerialId('ESC', 'escrow') id!: string;
  @Text() contractId!: string;
  @Money() amountPoisha!: number;
  @Money({ default: 0 }) releasedPoisha!: number;
  @Money({ default: 0 }) refundedPoisha!: number;
  @Money({ default: 0 }) feePoisha!: number;
  @Text({ default: 'PENDING' }) status!: EscrowStatus;
  @Timestamp({ default: () => 'now()' }) updatedAt!: Date;
}

export type PaymentStatus = 'PENDING' | 'SUCCEEDED' | 'FAILED' | 'TIMED_OUT';

@Entity('payments')
export class Payment {
  @SerialId('PAY', 'payment') id!: string;
  @Text() userId!: string;
  @Text() contractId!: string;
  @Money() amountPoisha!: number;
  @Text({ default: 'PENDING' }) status!: PaymentStatus;
  @Text({ nullable: true }) gatewayReference!: string | null;
  @Text({ nullable: true }) failureReason!: string | null;
  @CreatedAt() createdAt!: Date;
  @Timestamp({ default: () => 'now()' }) updatedAt!: Date;
}

@Entity('gateway_events')
export class GatewayEvent {
  @SerialId('GEV', 'gateway_event') id!: string;
  @Text({ nullable: true }) eventId!: string | null;
  @Text({ nullable: true }) payload!: string | null;
  @Bool() signatureValid!: boolean;
  @Text({ nullable: true }) result!: string | null;
  @CreatedAt() createdAt!: Date;
}

@Entity('payout_accounts')
export class PayoutAccount {
  @SerialId('ACC', 'payout_account') id!: string;
  @Text() userId!: string;
  @Text() provider!: string;
  @Text({ nullable: true }) accountEncrypted!: string | null;
  @Text() lastFour!: string;
  @CreatedAt() createdAt!: Date;
}

export type PayoutStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

@Entity('payouts')
export class Payout {
  @SerialId('WDR', 'payout') id!: string;
  @Text() userId!: string;
  @Text() payoutAccountId!: string;
  @Money() amountPoisha!: number;
  @Text({ default: 'PENDING' }) status!: PayoutStatus;
  @Text({ nullable: true }) rejectionReason!: string | null;
  @Text({ nullable: true }) reviewedById!: string | null;
  @Timestamp({ nullable: true }) reviewedAt!: Date | null;
  @CreatedAt() createdAt!: Date;
}
