import { Global, Module } from '@nestjs/common';

import { AuditService } from '@/platform/audit.service';
import { CryptoService } from '@/platform/crypto.service';
import { DomainEvents } from '@/platform/domain-events.service';
import { IdempotencyService } from '@/platform/idempotency.service';
import { QueueService } from '@/platform/queue.service';
import { SettingsService } from '@/platform/settings.service';

const services = [
  AuditService,
  CryptoService,
  DomainEvents,
  IdempotencyService,
  QueueService,
  SettingsService,
];

/** Cross-cutting services that every feature module uses. */
@Global()
@Module({ providers: services, exports: services })
export class PlatformModule {}
