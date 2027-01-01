import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
  UnauthorizedException,
} from '@nestjs/common';
import { setTimeout as sleep } from 'node:timers/promises';
import { DataSource, EntityManager } from 'typeorm';

import { lockRow, sqlOne } from '@/common/database/sql';
import { inTransaction } from '@/common/database/transaction';
import { SYSTEM_ACTOR, UserActor } from '@/common/types/actor.type';
import { ContractsService } from '@/contracts/contracts.service';
import { GatewayEvent, Payment } from '@/database/entities/money.entities';
import {
  GatewayOutcome,
  PAYMENT_GATEWAY_PORT,
  PaymentGatewayPort,
  SignedEvent,
} from '@/payments/payment-gateway.port';
import { IdempotencyService } from '@/platform/idempotency.service';
import { QueueService } from '@/platform/queue.service';
import { available, LedgerService, line, system } from '@/wallet/ledger.service';

const REGISTER_QUEUE = 'payment-register';
const MAX_RETRIES = 3;
const FIRST_RETRY_MS = 100;

interface GatewayMessage {
  eventId: string;
  type: 'payment.succeeded' | 'payment.failed' | 'payment.timed_out';
  paymentId: string;
  amountPoisha: number;
  reason: string | null;
}

export interface FundingView {
  /** FUNDED when work may begin; PAYMENT_REQUIRED while the checkout is not finished. */
  status: 'FUNDED' | 'PAYMENT_REQUIRED' | 'PAYMENT_FAILED';
  contractId: string;
  payment: {
    id: string;
    amountPoisha: number;
    status: string;
    failureReason: string | null;
    checkoutUrl: string | null;
  } | null;
}

/** Funds contracts from the wallet or, when the balance is too low, through the mock gateway. */
@Injectable()
export class PaymentsService implements OnModuleInit {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly contractsService: ContractsService,
    private readonly ledgerService: LedgerService,
    private readonly idempotencyService: IdempotencyService,
    private readonly queueService: QueueService,
    @Inject(PAYMENT_GATEWAY_PORT) private readonly gateway: PaymentGatewayPort,
  ) {}

  onModuleInit(): void {
    this.queueService.register(REGISTER_QUEUE, async (manager, payload) => {
      const payment = await manager.findOneBy(Payment, { id: String(payload.paymentId) });
      if (payment?.status === 'PENDING' && !payment.gatewayReference) {
        const { reference } = await this.gateway.create(this.toGateway(payment));
        await manager.update(Payment, payment.id, { gatewayReference: reference });
      }
    });
  }

  /**
   * Funds the escrow at once when the balance is enough. Otherwise it starts a gateway payment
   * for the missing amount, and the contract is funded when the signed confirmation arrives.
   */
  async fund(
    actor: UserActor,
    key: string,
    contractId: string,
    outcome: GatewayOutcome | undefined,
  ): Promise<FundingView> {
    const { paymentId, isNew } = await this.idempotencyService.run(
      actor.id,
      key,
      `contract.fund:${contractId}`,
      { outcome },
      async (manager) => {
        const contract = await this.contractsService.lockForClient(manager, actor, contractId);
        if (contract.status !== 'AWAITING_ESCROW') {
          throw new ConflictException(`This contract is ${contract.status} and cannot be funded.`);
        }
        if (contract.fundingDueAt <= new Date()) {
          throw new ConflictException('The time to fund this contract has ended.');
        }
        const wallet = await this.ledgerService.lockWallet(manager, actor.id);
        const shortfall = contract.amountPoisha - wallet.availablePoisha;
        if (shortfall <= 0) {
          await this.contractsService.fund(manager, contract, actor);
          return { paymentId: null, isNew: false };
        }
        return this.preparePayment(manager, actor.id, contractId, shortfall);
      },
    );
    if (paymentId && isNew) await this.registerWithGateway(paymentId);
    if (paymentId && outcome) {
      const payment = await this.dataSource.getRepository(Payment).findOneByOrFail({
        id: paymentId,
      });
      if (payment.status === 'PENDING') await this.simulate(payment, outcome);
    }
    return this.view(contractId, paymentId);
  }

  /** Finishes the simulated checkout with a chosen result, through the same signed webhook. */
  async completeCheckout(
    actor: UserActor,
    paymentId: string,
    outcome: GatewayOutcome,
  ): Promise<FundingView> {
    const payment = await this.dataSource
      .getRepository(Payment)
      .findOneBy({ id: paymentId, userId: actor.id });
    if (!payment) throw new NotFoundException('Payment not found.');
    if (payment.status !== 'PENDING') {
      throw new ConflictException(`This payment is already ${payment.status}.`);
    }
    await this.simulate(payment, outcome);
    return this.view(payment.contractId, paymentId);
  }

  /** Verifies and stores a provider event, then applies it once (FR-19.3, FR-23.2, FR-23.3). */
  async handleWebhook(event: SignedEvent): Promise<{ status: 'processed' | 'duplicate' }> {
    if (!this.gateway.verify(event)) {
      await this.dataSource.getRepository(GatewayEvent).insert({
        payload: event.body.slice(0, 10_000),
        signatureValid: false,
        result: 'REJECTED_SIGNATURE',
      });
      throw new UnauthorizedException('The webhook signature is not valid.');
    }
    const message = this.parse(event.body);
    return inTransaction(this.dataSource, async (manager) => {
      const stored = await sqlOne<{ id: string }>(
        manager,
        `INSERT INTO gateway_events (event_id, payload, signature_valid) VALUES ($1, $2, true)
         ON CONFLICT DO NOTHING RETURNING id`,
        [message.eventId, event.body],
      );
      if (!stored) return { status: 'duplicate' as const };
      const result = await this.apply(manager, message);
      await manager.update(GatewayEvent, stored.id, { result });
      return { status: 'processed' as const };
    });
  }

  private async apply(manager: EntityManager, message: GatewayMessage): Promise<string> {
    // Contract first, then payment: the same order as funding, so they cannot deadlock.
    const found = await manager.findOneBy(Payment, { id: message.paymentId });
    if (!found) return 'UNKNOWN_PAYMENT';
    const contract = await this.contractsService.lockById(manager, found.contractId);
    const payment = await lockRow(manager, Payment, { id: found.id }, 'Payment');
    if (payment.status === 'SUCCEEDED') return 'ALREADY_SUCCEEDED';
    if (message.amountPoisha !== payment.amountPoisha) return 'AMOUNT_MISMATCH';

    if (message.type !== 'payment.succeeded') {
      if (payment.status !== 'PENDING') return 'ALREADY_FINISHED';
      const status = message.type === 'payment.failed' ? 'FAILED' : 'TIMED_OUT';
      const reason = (message.reason ?? 'The payment was not completed.').slice(0, 500);
      await manager.update(Payment, payment.id, {
        status,
        failureReason: reason,
        updatedAt: new Date(),
      });
      await this.contractsService.notify(manager, contract, 'payment.failed', [payment.userId], {
        reason,
      });
      return status;
    }

    // Money that arrived is always credited, even after a time-out or a cancelled contract.
    await this.ledgerService.post(manager, {
      type: 'GATEWAY_PAYMENT',
      key: `gateway-payment:${payment.id}`,
      contractId: contract.id,
      actor: SYSTEM_ACTOR,
      lines: [
        ...line('DEBIT', system('GATEWAY_CLEARING'), payment.amountPoisha),
        ...line('CREDIT', available(payment.userId), payment.amountPoisha),
      ],
    });
    await manager.update(Payment, payment.id, {
      status: 'SUCCEEDED',
      failureReason: null,
      updatedAt: new Date(),
    });
    const wallet = await this.ledgerService.lockWallet(manager, payment.userId);
    if (contract.status !== 'AWAITING_ESCROW' || wallet.availablePoisha < contract.amountPoisha) {
      return 'CREDITED_TO_WALLET';
    }
    await this.contractsService.fund(manager, contract, {
      ...SYSTEM_ACTOR,
      id: payment.userId,
    });
    return 'FUNDED';
  }

  private async preparePayment(
    manager: EntityManager,
    userId: string,
    contractId: string,
    amountPoisha: number,
  ): Promise<{ paymentId: string; isNew: boolean }> {
    const pending = await manager.findOneBy(Payment, { contractId, status: 'PENDING' });
    if (pending && pending.amountPoisha === amountPoisha) {
      return { paymentId: pending.id, isNew: false };
    }
    if (pending) {
      // The balance changed since the last checkout, so the old amount is no longer right.
      await manager.update(Payment, pending.id, {
        status: 'FAILED',
        failureReason: 'Replaced by a new payment.',
        updatedAt: new Date(),
      });
    }
    const payment = await manager
      .getRepository(Payment)
      .save({ userId, contractId, amountPoisha, status: 'PENDING' as const });
    return { paymentId: payment.id, isNew: true };
  }

  /** Retries with growing pauses. If the provider stays down, the queue finishes it (NFR-26). */
  private async registerWithGateway(paymentId: string): Promise<void> {
    const repository = this.dataSource.getRepository(Payment);
    const payment = await repository.findOneByOrFail({ id: paymentId });
    for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
      if (attempt > 0) await sleep(FIRST_RETRY_MS * 2 ** (attempt - 1));
      try {
        const { reference } = await this.gateway.create(this.toGateway(payment));
        await repository.update(paymentId, { gatewayReference: reference });
        return;
      } catch (error) {
        this.logger.warn(`Gateway attempt ${attempt + 1} failed: ${(error as Error).message}`);
      }
    }
    await this.queueService.add(this.dataSource.manager, REGISTER_QUEUE, { paymentId });
  }

  private async simulate(payment: Payment, outcome: GatewayOutcome): Promise<void> {
    await this.handleWebhook(await this.gateway.execute(this.toGateway(payment), outcome));
  }

  private async view(contractId: string, paymentId: string | null): Promise<FundingView> {
    const payment = paymentId
      ? await this.dataSource.getRepository(Payment).findOneByOrFail({ id: paymentId })
      : null;
    const isFunded = !payment || payment.status === 'SUCCEEDED';
    return {
      status: isFunded
        ? 'FUNDED'
        : payment.status === 'PENDING'
          ? 'PAYMENT_REQUIRED'
          : 'PAYMENT_FAILED',
      contractId,
      payment: payment && {
        id: payment.id,
        amountPoisha: payment.amountPoisha,
        status: payment.status,
        failureReason: payment.failureReason,
        checkoutUrl:
          payment.status === 'PENDING' ? this.gateway.checkoutUrl(this.toGateway(payment)) : null,
      },
    };
  }

  private parse(body: string): GatewayMessage {
    try {
      const message = JSON.parse(body) as Partial<GatewayMessage> | null;
      if (
        typeof message?.eventId === 'string' &&
        message.eventId.length <= 100 &&
        typeof message.paymentId === 'string' &&
        Number.isSafeInteger(message.amountPoisha) &&
        ['payment.succeeded', 'payment.failed', 'payment.timed_out'].includes(message.type ?? '')
      ) {
        return message as GatewayMessage;
      }
    } catch {
      // Reported below.
    }
    throw new BadRequestException('The webhook body is not a known payment event.');
  }

  private toGateway({ id, amountPoisha }: Payment) {
    return { paymentId: id, amountPoisha };
  }
}
