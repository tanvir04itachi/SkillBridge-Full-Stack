import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';

import { sqlPage, SqlParams } from '@/common/database/sql';
import { CursorPage, CursorPageQueryDto } from '@/common/pagination/cursor-page';
import { Actor } from '@/common/types/actor.type';
import { AuditLog } from '@/database/entities/audit-log.entity';

export interface AuditEntry {
  action: string;
  entityType: string;
  entityId: string;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
}

export interface AuditFilter {
  actorId?: string;
  action?: string;
  entityType?: string;
  entityId?: string;
}

@Injectable()
export class AuditService {
  constructor(private readonly dataSource: DataSource) {}

  /** Writes the record in the caller's transaction, so an action is never saved without it. */
  async record(manager: EntityManager, actor: Actor, entry: AuditEntry): Promise<void> {
    await manager.insert(AuditLog, {
      actorId: actor.id,
      ipAddress: actor.ipAddress,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId,
      beforeValues: (entry.before ?? null) as never,
      afterValues: {
        ...entry.after,
        ...(actor.role === 'SYSTEM' ? { actor: 'SYSTEM' } : {}),
      } as never,
    });
  }

  async list(filter: AuditFilter, page: CursorPageQueryDto): Promise<CursorPage<unknown>> {
    const params = new SqlParams();
    const where: string[] = [];
    if (filter.actorId) where.push(`a.actor_id = ${params.add(filter.actorId)}`);
    if (filter.action) where.push(`a.action = ${params.add(filter.action)}`);
    if (filter.entityType) where.push(`a.entity_type = ${params.add(filter.entityType)}`);
    if (filter.entityId) where.push(`a.entity_id = ${params.add(filter.entityId)}`);
    return sqlPage(
      this.dataSource,
      {
        fields: `a.id, a.actor_id, u.full_name AS actor_name, a.action, a.entity_type, a.entity_id,
                 a.before_values, a.after_values, a.ip_address, a.created_at`,
        from: 'audit_logs a LEFT JOIN users u ON u.id = a.actor_id',
        where,
        params,
        at: 'a.created_at',
        id: 'a.id',
      },
      page,
    );
  }
}
