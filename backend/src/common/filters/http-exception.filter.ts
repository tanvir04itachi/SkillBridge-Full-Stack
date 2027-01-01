import {
  ArgumentsHost,
  BadRequestException,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
  ValidationError,
} from '@nestjs/common';
import { Request, Response } from 'express';

import { CORRELATION_HEADER } from '@/common/middleware/correlation-id.middleware';

interface FieldError {
  field?: string;
  message: string;
}

interface ProblemResponse {
  type: string;
  title: string;
  status: number;
  detail: string;
  instance: string;
  correlationId?: string;
  errors?: FieldError[];
}

const PROBLEMS: Record<number, { slug: string; title: string }> = {
  400: { slug: 'bad-request', title: 'Bad request' },
  401: { slug: 'unauthenticated', title: 'Authentication required' },
  403: { slug: 'forbidden', title: 'Access denied' },
  404: { slug: 'not-found', title: 'Not found' },
  409: { slug: 'conflict', title: 'Conflict' },
  413: { slug: 'payload-too-large', title: 'File or request too large' },
  415: { slug: 'unsupported-media-type', title: 'Unsupported file type' },
  422: { slug: 'unprocessable', title: 'Request cannot be processed' },
  429: { slug: 'too-many-requests', title: 'Too many requests' },
  503: { slug: 'service-unavailable', title: 'Service unavailable' },
};

const SERVER_ERROR = { slug: 'internal-server-error', title: 'Internal server error' };
const REQUEST_ERROR = { slug: 'request-error', title: 'Request failed' };

/** Turns class-validator output into the field errors used by the API contract. */
export function validationException(errors: ValidationError[]): BadRequestException {
  const flatten = (items: ValidationError[], prefix = ''): FieldError[] =>
    items.flatMap((item) => [
      ...Object.values(item.constraints ?? {}).map((message) => ({
        field: `${prefix}${item.property}`,
        message,
      })),
      ...flatten(item.children ?? [], `${prefix}${item.property}.`),
    ]);

  return new BadRequestException({
    type: 'https://skillbridge.local/problems/validation-error',
    title: 'Validation failed',
    message: 'One or more fields are invalid.',
    errors: flatten(errors),
  });
}

@Catch()
export class HttpExceptionProblemFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionProblemFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const context = host.switchToHttp();
    const request = context.getRequest<Request>();
    const response = context.getResponse<Response>();
    const correlationId = request.header(CORRELATION_HEADER);
    const status = this.statusOf(exception);

    if (status >= 500) {
      this.logger.error(
        `${request.method} ${request.path} failed [${correlationId ?? 'no-id'}]`,
        exception instanceof Error ? exception.stack : String(exception),
      );
    }
    if (response.headersSent) {
      response.end();
      return;
    }

    const problem = this.toProblem(exception, status, request.path, correlationId);
    response.status(status).type('application/problem+json').json(problem);
  }

  private toProblem(
    exception: unknown,
    status: number,
    instance: string,
    correlationId: string | undefined,
  ): ProblemResponse {
    const raw = exception instanceof HttpException ? exception.getResponse() : undefined;
    const body = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
    const known = PROBLEMS[status] ?? (status >= 500 ? SERVER_ERROR : REQUEST_ERROR);
    return {
      type: this.text(body.type) ?? `https://skillbridge.local/problems/${known.slug}`,
      title: this.text(body.title) ?? known.title,
      status,
      detail:
        this.text(body.detail) ??
        this.text(body.message) ??
        this.text(raw) ??
        (status >= 500
          ? 'An unexpected error occurred. Try again later.'
          : 'The request could not be completed.'),
      instance,
      correlationId,
      ...(Array.isArray(body.errors) ? { errors: body.errors as FieldError[] } : {}),
    };
  }

  /** Express body parsers throw plain errors that carry a 4xx status, such as malformed JSON. */
  private statusOf(exception: unknown): number {
    if (exception instanceof HttpException) return exception.getStatus();
    const status = (exception as { status?: unknown } | null)?.status;
    return typeof status === 'number' && status >= 400 && status < 500
      ? status
      : HttpStatus.INTERNAL_SERVER_ERROR;
  }

  private text(value: unknown): string | undefined {
    return typeof value === 'string' && value.length > 0 ? value : undefined;
  }
}
