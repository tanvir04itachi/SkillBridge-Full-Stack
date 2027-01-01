import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';

import { sqlOne, sqlPage, SqlParams } from '@/common/database/sql';
import { inTransaction } from '@/common/database/transaction';
import { CursorPage, CursorPageQueryDto } from '@/common/pagination/cursor-page';
import { isStaff, UserActor } from '@/common/types/actor.type';
import { Conversation, ConversationParticipant, Message } from '@/database/entities/trust.entities';
import { ATTACHMENT_LIMITS, FilesService, UploadedContent } from '@/files/files.service';
import { maskContacts } from '@/messaging/contact-mask';
import { DomainEvents } from '@/platform/domain-events.service';
import { BlocksService } from '@/profiles/blocks.service';

export interface MessageView {
  id: string;
  conversationId: string;
  senderId: string;
  body: string | null;
  createdAt: Date;
  [field: string]: unknown;
}

export interface ConversationAccess {
  id: string;
  clientId: string;
  studentId: string;
  contractId: string | null;
  isFunded: boolean;
  bidStatus: string;
}

const READ_ONLY = "(cv.contract_id IS NULL AND b.status IN ('WITHDRAWN', 'REJECTED'))";
const MESSAGE_FIELDS = `
  m.id, m.conversation_id, m.sender_id, u.full_name AS sender_name, u.role AS sender_role,
  CASE WHEN m.hidden_at IS NULL THEN m.body END AS body, (m.hidden_at IS NOT NULL) AS is_hidden,
  CASE WHEN f.id IS NOT NULL AND m.hidden_at IS NULL THEN jsonb_build_object('fileId', f.id,
    'name', f.original_name, 'mimeType', f.mime_type, 'sizeBytes', f.size_bytes) END AS file,
  m.created_at`;
const MESSAGE_FROM = `messages m JOIN users u ON u.id = m.sender_id
  LEFT JOIN files f ON f.id = m.file_id AND f.deleted_at IS NULL`;

/** Private threads between a bidder and a client, which continue on the contract (FR-30). */
@Injectable()
export class ConversationsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly blocksService: BlocksService,
    private readonly filesService: FilesService,
    private readonly domainEvents: DomainEvents,
  ) {}

  async list(userId: string, page: CursorPageQueryDto): Promise<CursorPage<unknown>> {
    const params = new SqlParams();
    const user = params.add(userId);
    return sqlPage(
      this.dataSource,
      {
        fields: `cv.id, cv.bid_id, cv.contract_id, j.id AS job_id, j.title AS job_title,
          ${READ_ONLY} AS is_read_only, o.id AS other_user_id, o.full_name AS other_user_name,
          op.last_read_at AS other_last_read_at, cv.last_message_at,
          (SELECT CASE WHEN m.hidden_at IS NULL THEN left(m.body, 120) END FROM messages m
            WHERE m.conversation_id = cv.id ORDER BY m.created_at DESC, m.id DESC LIMIT 1)
            AS last_message,
          (SELECT count(*) FROM messages m WHERE m.conversation_id = cv.id
            AND m.sender_id <> ${user} AND m.created_at > COALESCE(p.last_read_at, '-infinity'))
            AS unread_count`,
        from: `conversation_participants p JOIN conversations cv ON cv.id = p.conversation_id
          JOIN bids b ON b.id = cv.bid_id JOIN jobs j ON j.id = b.job_id
          JOIN conversation_participants op ON op.conversation_id = cv.id
            AND op.user_id <> p.user_id
          JOIN users o ON o.id = op.user_id`,
        where: [`p.user_id = ${user}`],
        params,
        at: 'cv.last_message_at',
        id: 'cv.id',
      },
      page,
    );
  }

  async getForBid(actor: UserActor, bidId: string) {
    const conversation = await this.dataSource.getRepository(Conversation).findOneBy({ bidId });
    if (!conversation) throw new NotFoundException('Conversation not found.');
    const access = await this.requireAccess(actor, conversation.id);
    return {
      id: access.id,
      bidId,
      contractId: access.contractId,
      clientId: access.clientId,
      studentId: access.studentId,
      isReadOnly: this.isReadOnly(access),
    };
  }

  async listMessages(
    actor: UserActor,
    conversationId: string,
    page: CursorPageQueryDto,
  ): Promise<CursorPage<MessageView>> {
    await this.requireAccess(actor, conversationId);
    const params = new SqlParams();
    return sqlPage<MessageView>(
      this.dataSource,
      {
        fields: MESSAGE_FIELDS,
        from: MESSAGE_FROM,
        where: [`m.conversation_id = ${params.add(conversationId)}`],
        params,
        at: 'm.created_at',
        id: 'm.id',
      },
      page,
    );
  }

  async send(actor: UserActor, conversationId: string, body: string): Promise<MessageView> {
    return this.save(actor, conversationId, body, async () => null);
  }

  async attach(
    actor: UserActor,
    conversationId: string,
    body: string | undefined,
    files: UploadedContent[],
  ): Promise<MessageView> {
    if (files.length === 0) throw new BadRequestException('Attach a file in the "files" field.');
    await this.requireWritable(actor, conversationId);
    return this.filesService.withUploads(files, ATTACHMENT_LIMITS, ([content]) =>
      this.save(actor, conversationId, body ?? content.originalName, async (manager) => {
        return (await this.filesService.record(manager, actor.id, content)).id;
      }),
    );
  }

  async markRead(actor: UserActor, conversationId: string): Promise<void> {
    const result = await this.dataSource
      .getRepository(ConversationParticipant)
      .update({ conversationId, userId: actor.id }, { lastReadAt: new Date() });
    if (!result.affected) throw new NotFoundException('Conversation not found.');
  }

  /** Participants and staff may read. Anyone else learns nothing, not even that it exists. */
  async requireAccess(
    actor: Pick<UserActor, 'id' | 'role'>,
    conversationId: string,
    manager: EntityManager = this.dataSource.manager,
  ): Promise<ConversationAccess> {
    const access = await sqlOne<ConversationAccess>(
      manager,
      `SELECT cv.id, j.client_id, b.student_id, cv.contract_id, b.status AS bid_status,
              (c.funded_at IS NOT NULL) AS is_funded
       FROM conversations cv JOIN bids b ON b.id = cv.bid_id JOIN jobs j ON j.id = b.job_id
       LEFT JOIN contracts c ON c.id = cv.contract_id WHERE cv.id = $1`,
      [conversationId],
    );
    if (!access || (![access.clientId, access.studentId].includes(actor.id) && !isStaff(actor))) {
      throw new NotFoundException('Conversation not found.');
    }
    return access;
  }

  private async requireWritable(
    actor: UserActor,
    conversationId: string,
    manager?: EntityManager,
  ): Promise<ConversationAccess> {
    const access = await this.requireAccess(actor, conversationId, manager);
    if (this.isReadOnly(access)) {
      throw new ConflictException('This bid is closed, so its conversation is read-only.');
    }
    // A block stops bid threads. Contract conversations continue (FR-50.1).
    if (
      !access.contractId &&
      !isStaff(actor) &&
      (await this.blocksService.isBlocked(access.clientId, access.studentId, manager))
    ) {
      throw new ConflictException('Messages are not available between these accounts.');
    }
    return access;
  }

  private async save(
    actor: UserActor,
    conversationId: string,
    body: string,
    storeFile: (manager: EntityManager) => Promise<string | null>,
  ): Promise<MessageView> {
    const { message, access } = await inTransaction(this.dataSource, async (manager) => {
      const checked = await this.requireWritable(actor, conversationId, manager);
      const saved = await manager.getRepository(Message).save({
        conversationId,
        senderId: actor.id,
        body: checked.isFunded ? body : maskContacts(body).slice(0, 4000),
        fileId: await storeFile(manager),
      });
      await manager.update(Conversation, conversationId, { lastMessageAt: new Date() });
      await this.domainEvents.publish(
        manager,
        'message.received',
        [checked.clientId, checked.studentId].filter((id) => id !== actor.id),
        { conversationId },
      );
      const view = await sqlOne<MessageView>(
        manager,
        `SELECT ${MESSAGE_FIELDS} FROM ${MESSAGE_FROM} WHERE m.id = $1`,
        [saved.id],
      );
      return { message: view as MessageView, access: checked };
    });
    this.domainEvents.signal('message.created', {
      userIds: [access.clientId, access.studentId],
      message,
    });
    return message;
  }

  private isReadOnly({ contractId, bidStatus }: ConversationAccess): boolean {
    return !contractId && ['WITHDRAWN', 'REJECTED'].includes(bidStatus);
  }
}
