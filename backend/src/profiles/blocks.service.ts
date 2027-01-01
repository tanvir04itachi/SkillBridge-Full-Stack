import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager, In } from 'typeorm';

import { sqlOne, sqlPage, SqlParams } from '@/common/database/sql';
import { Role } from '@/common/enums/role.enum';
import { CursorPage, CursorPageQueryDto } from '@/common/pagination/cursor-page';
import { UserBlock } from '@/database/entities/platform.entities';
import { User } from '@/database/entities/user.entity';
import { DomainEvents } from '@/platform/domain-events.service';

/** Blocks between users (FR-50). The blocked person is never told. */
@Injectable()
export class BlocksService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly domainEvents: DomainEvents,
  ) {}

  async list(userId: string, page: CursorPageQueryDto): Promise<CursorPage<unknown>> {
    const params = new SqlParams();
    return sqlPage(
      this.dataSource,
      {
        fields: 'b.blocked_id AS user_id, u.full_name, u.role, b.created_at',
        from: 'user_blocks b JOIN users u ON u.id = b.blocked_id',
        where: [`b.blocker_id = ${params.add(userId)}`],
        params,
        at: 'b.created_at',
        id: 'b.blocked_id',
      },
      page,
    );
  }

  /** Safe to repeat. */
  async block(userId: string, targetId: string): Promise<void> {
    if (userId === targetId) throw new BadRequestException('You cannot block yourself.');
    const target = await this.dataSource
      .getRepository(User)
      .existsBy({ id: targetId, role: In([Role.STUDENT, Role.CLIENT]) });
    if (!target) throw new NotFoundException('User not found.');
    await this.dataSource
      .createQueryBuilder()
      .insert()
      .into(UserBlock)
      .values({ blockerId: userId, blockedId: targetId })
      .orIgnore()
      .execute();
    this.domainEvents.signal('matching.changed', undefined);
  }

  async unblock(userId: string, targetId: string): Promise<void> {
    const result = await this.dataSource
      .getRepository(UserBlock)
      .delete({ blockerId: userId, blockedId: targetId });
    if (!result.affected) throw new NotFoundException('You have not blocked this user.');
    this.domainEvents.signal('matching.changed', undefined);
  }

  /** True when either person has blocked the other. */
  async isBlocked(
    first: string,
    second: string,
    manager: EntityManager = this.dataSource.manager,
  ): Promise<boolean> {
    const row = await sqlOne<{ blocked: boolean }>(
      manager,
      `SELECT EXISTS (SELECT 1 FROM user_blocks
         WHERE (blocker_id, blocked_id) IN (($1, $2), ($2, $1))) AS blocked`,
      [first, second],
    );
    return row?.blocked ?? false;
  }
}
