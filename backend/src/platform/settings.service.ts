import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';

import { inTransaction } from '@/common/database/transaction';
import { Actor } from '@/common/types/actor.type';
import { PlatformSetting } from '@/database/entities/platform.entities';
import { AuditService } from '@/platform/audit.service';
import { DEFAULT_SETTINGS, Settings } from '@/platform/settings';

@Injectable()
export class SettingsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly auditService: AuditService,
  ) {}

  /** Current values: defaults, replaced by anything an administrator has saved. */
  async get(manager: EntityManager = this.dataSource.manager): Promise<Settings> {
    const rows = await manager.find(PlatformSetting);
    const saved = Object.fromEntries(rows.map((row) => [row.key, row.value]));
    return { ...DEFAULT_SETTINGS, ...saved };
  }

  /** Saves the given values. They affect new actions; existing contracts keep their terms. */
  async update(changes: Partial<Settings>, actor: Actor): Promise<Settings> {
    return inTransaction(this.dataSource, async (manager) => {
      const before = await this.get(manager);
      const entries = Object.entries(changes).filter(([, value]) => value !== undefined);
      if (entries.length > 0) {
        await manager.getRepository(PlatformSetting).upsert(
          entries.map(([key, value]) => ({
            key,
            value: value as never,
            updatedById: actor.id,
            updatedAt: new Date(),
          })),
          ['key'],
        );
        await this.auditService.record(manager, actor, {
          action: 'SETTINGS_UPDATED',
          entityType: 'platform_settings',
          entityId: 'platform',
          before: Object.fromEntries(entries.map(([key]) => [key, before[key as keyof Settings]])),
          after: Object.fromEntries(entries),
        });
      }
      return this.get(manager);
    });
  }
}
