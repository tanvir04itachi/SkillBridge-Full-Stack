import { Controller, Delete, Get, HttpCode, Param, Res, StreamableFile } from '@nestjs/common';
import { ApiOperation, ApiProduces, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';

import { Auth, CurrentActor } from '@/common/decorators/auth.decorator';
import { UserActor } from '@/common/types/actor.type';
import { FileAccessService } from '@/files/file-access.service';

@ApiTags('Files')
@Auth()
@Controller('files')
export class FilesController {
  constructor(private readonly fileAccessService: FileAccessService) {}

  @Get(':fileId')
  @ApiProduces('application/octet-stream')
  @ApiOperation({
    summary: 'Download a file from a job, contract, conversation or dispute of mine',
  })
  async download(
    @CurrentActor() actor: UserActor,
    @Param('fileId') id: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    const { file, stream } = await this.fileAccessService.open(actor, id);
    response.set({
      'Cache-Control': 'private, no-store',
      'Content-Security-Policy': "default-src 'none'; sandbox",
    });
    return new StreamableFile(stream, {
      type: file.mimeType,
      length: file.sizeBytes,
      disposition: `attachment; filename*=UTF-8''${encodeName(file.originalName)}`,
    });
  }

  @Delete(':fileId')
  @HttpCode(204)
  @ApiOperation({ summary: 'Remove a job attachment before the first bid' })
  async remove(@CurrentActor() actor: UserActor, @Param('fileId') id: string) {
    await this.fileAccessService.remove(actor, id);
  }
}

/** RFC 5987 encoding, so Bangla names survive and nothing can break out of the header. */
function encodeName(name: string): string {
  return encodeURIComponent(Buffer.from(name).toString()).replace(
    /['()*]/g,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}
