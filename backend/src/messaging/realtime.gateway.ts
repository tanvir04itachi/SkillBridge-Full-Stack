import { Logger, OnModuleInit } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Namespace, Socket } from 'socket.io';

import { AccessTokenPayload } from '@/auth/auth.service';
import { JwtStrategy } from '@/auth/strategies/jwt.strategy';
import { AuthenticatedUser } from '@/common/types/authenticated-user.type';
import { ConversationsService } from '@/messaging/conversations.service';
import { NotificationsService } from '@/notifications/notifications.service';
import { DomainEvents } from '@/platform/domain-events.service';

interface SocketData {
  user: AuthenticatedUser;
  expiresAt: number;
  timer?: NodeJS.Timeout;
}
type UserSocket = Socket & { data: SocketData };

const room = (userId: string): string => `user:${userId}`;

/**
 * Live updates (FR-30.1). Every socket joins only the room of its own account, so a user can
 * receive nothing that was not addressed to them. The REST API stays the source of truth.
 */
@WebSocketGateway({
  namespace: 'realtime',
  cors: {
    // Read when a request arrives, after the environment file has been loaded.
    origin: (_origin: string, done: (error: Error | null, allowed: string) => void) =>
      done(null, process.env.FRONTEND_ORIGIN ?? 'http://localhost:3000'),
    credentials: true,
  },
  maxHttpBufferSize: 10_000,
})
export class RealtimeGateway
  implements OnModuleInit, OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect
{
  private readonly logger = new Logger(RealtimeGateway.name);
  @WebSocketServer() private readonly server!: Namespace;

  constructor(
    private readonly jwtService: JwtService,
    private readonly jwtStrategy: JwtStrategy,
    private readonly conversationsService: ConversationsService,
    private readonly notificationsService: NotificationsService,
    private readonly domainEvents: DomainEvents,
  ) {}

  onModuleInit(): void {
    this.domainEvents.onSignal('message.created', ({ userIds, message }) =>
      this.emit(userIds, 'message.created', message),
    );
    this.domainEvents.onSignal('account.closed', ({ userId }) =>
      this.server?.in(room(userId)).disconnectSockets(true),
    );
    this.notificationsService.onDelivered((userId, notification) =>
      this.emit([userId], 'notification.created', notification),
    );
    this.domainEvents.subscribe(async (_manager, { type, userIds, data }) => {
      const { contractId } = data;
      return contractId
        ? () => this.emit(userIds, 'contract.updated', { contractId, event: type })
        : undefined;
    });
  }

  afterInit(server: Namespace): void {
    server.use((socket, next) => {
      this.authenticate(socket as UserSocket).then(
        () => next(),
        () => next(new Error('unauthenticated')),
      );
    });
  }

  async handleConnection(socket: UserSocket): Promise<void> {
    const { user, expiresAt } = socket.data;
    await socket.join(room(user.id));
    // The client reconnects with a new token, exactly as it does for the REST API.
    socket.data.timer = setTimeout(
      () => socket.disconnect(true),
      Math.max(0, expiresAt - Date.now()),
    );
  }

  handleDisconnect(socket: UserSocket): void {
    clearTimeout(socket.data.timer);
  }

  /** Tells the other participant that someone is typing. Nothing is stored. */
  @SubscribeMessage('typing')
  async typing(
    @ConnectedSocket() socket: UserSocket,
    @MessageBody() body: { conversationId?: unknown; isTyping?: unknown } | undefined,
  ): Promise<{ ok: boolean }> {
    const { user } = socket.data;
    try {
      const access = await this.conversationsService.requireAccess(
        user,
        String(body?.conversationId ?? '').slice(0, 20),
      );
      const others = [access.clientId, access.studentId].filter((id) => id !== user.id);
      this.emit(others, 'typing.changed', {
        conversationId: access.id,
        userId: user.id,
        isTyping: body?.isTyping === true,
      });
      return { ok: true };
    } catch {
      return { ok: false };
    }
  }

  private async authenticate(socket: UserSocket): Promise<void> {
    const { token } = socket.handshake.auth as { token?: unknown };
    const payload = await this.jwtService.verifyAsync<AccessTokenPayload & { exp: number }>(
      String(token ?? ''),
    );
    socket.data.user = await this.jwtStrategy.validate(payload);
    socket.data.expiresAt = payload.exp * 1000;
  }

  private emit(userIds: string[], event: string, payload: unknown): void {
    try {
      this.server?.to(userIds.map(room)).emit(event, payload);
    } catch (error) {
      this.logger.error(`Could not send ${event}.`, (error as Error).stack);
    }
  }
}
