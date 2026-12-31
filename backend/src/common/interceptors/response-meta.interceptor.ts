import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Request } from 'express';
import { map, Observable } from 'rxjs';

import { CORRELATION_HEADER } from '@/common/middleware/correlation-id.middleware';

interface Envelope {
  data: unknown;
  meta?: Record<string, unknown>;
}

function isEnvelope(body: unknown): body is Envelope {
  return typeof body === 'object' && body !== null && !Array.isArray(body) && 'data' in body;
}

/** Adds meta.requestId to every JSON success response, as defined in the API contract. */
@Injectable()
export class ResponseMetaInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const requestId = context.switchToHttp().getRequest<Request>().header(CORRELATION_HEADER);
    return next
      .handle()
      .pipe(
        map((body: unknown) =>
          isEnvelope(body) ? { ...body, meta: { ...body.meta, requestId } } : body,
        ),
      );
  }
}
