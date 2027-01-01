import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';

import { Auth, CurrentActor } from '@/common/decorators/auth.decorator';
import { CursorPageQueryDto } from '@/common/pagination/cursor-page';
import { UserActor } from '@/common/types/actor.type';
import { BoolField, EnumField, ObjectListField } from '@/common/validators/fields';
import { NOTIFICATION_CATEGORIES, NotificationCategory } from '@/notifications/notification-types';
import { NotificationsService } from '@/notifications/notifications.service';

class PreferenceDto {
  @EnumField(NOTIFICATION_CATEGORIES, { example: 'MESSAGES' })
  category!: NotificationCategory;

  @BoolField()
  inApp!: boolean;

  @BoolField()
  email!: boolean;
}

class UpdatePreferencesDto {
  @ObjectListField(() => PreferenceDto, { min: 1, max: 6, uniqueBy: 'category' })
  preferences!: PreferenceDto[];
}

@ApiTags('Notifications')
@Auth()
@Controller()
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Get('notifications')
  @ApiOperation({ summary: 'List my notifications, newest first, with the unread count' })
  async list(@CurrentActor() actor: UserActor, @Query() page: CursorPageQueryDto) {
    return this.notificationsService.list(actor.id, page);
  }

  @Post('notifications/read-all')
  @HttpCode(200)
  @ApiOperation({ summary: 'Mark every notification as read' })
  async readAll(@CurrentActor() actor: UserActor) {
    return { data: { updated: await this.notificationsService.markAllRead(actor.id) } };
  }

  @Post('notifications/:notificationId/read')
  @HttpCode(204)
  @ApiOperation({ summary: 'Mark one notification as read' })
  async read(@CurrentActor() actor: UserActor, @Param('notificationId') id: string) {
    await this.notificationsService.markRead(actor.id, id);
  }

  @Get('notification-preferences')
  @ApiOperation({ summary: 'View how I am notified for each category' })
  async preferences(@CurrentActor() actor: UserActor) {
    return { data: await this.notificationsService.getPreferences(actor.id) };
  }

  @Patch('notification-preferences')
  @ApiOperation({ summary: 'Change how I am notified. Account notices always appear in the app' })
  async updatePreferences(@CurrentActor() actor: UserActor, @Body() dto: UpdatePreferencesDto) {
    return { data: await this.notificationsService.updatePreferences(actor.id, dto.preferences) };
  }
}
