import { Body, Controller, Get, HttpCode, Param, Post, Query, UploadedFiles } from '@nestjs/common';
import { ApiBody, ApiOperation, ApiTags } from '@nestjs/swagger';

import { Auth, CurrentActor } from '@/common/decorators/auth.decorator';
import { CursorPageQueryDto } from '@/common/pagination/cursor-page';
import { UserActor } from '@/common/types/actor.type';
import { StringField } from '@/common/validators/fields';
import { ATTACHMENT_LIMITS, UploadedContent } from '@/files/files.service';
import { AcceptUploads } from '@/files/upload.interceptors';
import { ConversationsService } from '@/messaging/conversations.service';

class SendMessageDto {
  @StringField({ max: 4000 })
  body!: string;
}

class AttachmentDto {
  @StringField({ max: 4000, optional: true })
  body?: string;
}

@ApiTags('Messages')
@Auth()
@Controller()
export class MessagingController {
  constructor(private readonly conversationsService: ConversationsService) {}

  @Get('conversations')
  @ApiOperation({ summary: 'List my conversations, most recent first' })
  async list(@CurrentActor() actor: UserActor, @Query() page: CursorPageQueryDto) {
    return this.conversationsService.list(actor.id, page);
  }

  @Get('bids/:bidId/conversation')
  @ApiOperation({ summary: 'Get the private thread of a bid' })
  async forBid(@CurrentActor() actor: UserActor, @Param('bidId') id: string) {
    return { data: await this.conversationsService.getForBid(actor, id) };
  }

  @Get('conversations/:conversationId/messages')
  @ApiOperation({ summary: 'Read messages, newest first' })
  async messages(
    @CurrentActor() actor: UserActor,
    @Param('conversationId') id: string,
    @Query() page: CursorPageQueryDto,
  ) {
    return this.conversationsService.listMessages(actor, id, page);
  }

  @Post('conversations/:conversationId/messages')
  @ApiOperation({ summary: 'Send a message. Contact details are hidden until funding' })
  async send(
    @CurrentActor() actor: UserActor,
    @Param('conversationId') id: string,
    @Body() dto: SendMessageDto,
  ) {
    return { data: await this.conversationsService.send(actor, id, dto.body) };
  }

  @Post('conversations/:conversationId/read')
  @HttpCode(204)
  @ApiOperation({ summary: 'Mark every message in a conversation as read' })
  async read(@CurrentActor() actor: UserActor, @Param('conversationId') id: string) {
    await this.conversationsService.markRead(actor, id);
  }

  @Post('conversations/:conversationId/attachments')
  @AcceptUploads(ATTACHMENT_LIMITS)
  @ApiBody({
    schema: {
      type: 'object',
      required: ['files'],
      properties: {
        body: { type: 'string' },
        files: { type: 'array', items: { type: 'string', format: 'binary' }, maxItems: 1 },
      },
    },
  })
  @ApiOperation({ summary: 'Send one file of up to 20 MB, with an optional message' })
  async attach(
    @CurrentActor() actor: UserActor,
    @Param('conversationId') id: string,
    @Body() dto: AttachmentDto,
    @UploadedFiles() files: UploadedContent[] = [],
  ) {
    return { data: await this.conversationsService.attach(actor, id, dto.body, files) };
  }
}
