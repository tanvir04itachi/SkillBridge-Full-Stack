import {
  applyDecorators,
  CanActivate,
  ExecutionContext,
  mixin,
  PayloadTooLargeException,
  Type,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiResponse } from '@nestjs/swagger';
import { Request } from 'express';

import { UploadLimits } from '@/files/files.service';

const FORM_OVERHEAD_BYTES = 1024 * 1024;

/** Refuses an oversized request before any of it is read into memory. */
function requestSizeGuard(maxBytes: number): Type<CanActivate> {
  class RequestSizeGuard implements CanActivate {
    canActivate(context: ExecutionContext): boolean {
      const length = Number(context.switchToHttp().getRequest<Request>().headers['content-length']);
      if (!Number.isFinite(length) || length > maxBytes + FORM_OVERHEAD_BYTES) {
        throw new PayloadTooLargeException(
          `Files must not exceed ${maxBytes / 1024 / 1024} MB in total.`,
        );
      }
      return true;
    }
  }
  return mixin(RequestSizeGuard);
}

/** Accepts a multipart form whose files are in the `files` field. */
export function AcceptUploads({ maxFiles, maxTotalBytes }: UploadLimits) {
  return applyDecorators(
    UseGuards(requestSizeGuard(maxTotalBytes)),
    UseInterceptors(
      FilesInterceptor('files', maxFiles, {
        limits: { fileSize: maxTotalBytes, files: maxFiles, fieldSize: 64 * 1024 },
      }),
    ),
    ApiConsumes('multipart/form-data'),
    ApiResponse({ status: 413, description: 'The files are too large.' }),
    ApiResponse({ status: 415, description: 'A file type is not accepted.' }),
  );
}
