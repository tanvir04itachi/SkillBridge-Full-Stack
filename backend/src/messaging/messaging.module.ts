import { Module } from '@nestjs/common';

import { AuthModule } from '@/auth/auth.module';
import { FilesModule } from '@/files/files.module';
import { ConversationsService } from '@/messaging/conversations.service';
import { MessagingController } from '@/messaging/messaging.controller';
import { RealtimeGateway } from '@/messaging/realtime.gateway';
import { NotificationsModule } from '@/notifications/notifications.module';
import { ProfilesModule } from '@/profiles/profiles.module';

@Module({
  imports: [AuthModule, FilesModule, NotificationsModule, ProfilesModule],
  controllers: [MessagingController],
  providers: [ConversationsService, RealtimeGateway],
})
export class MessagingModule {}
