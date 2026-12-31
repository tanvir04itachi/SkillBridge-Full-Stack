import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus } from '@nestjs/common';
import { Request, Response } from 'express';

interface ProblemResponse {
  type: string;
  title: string;
  status: number;
  detail: string;
  instance: string;
  errors?: Array<{ field?: string; message: string }>;
}

@Catch()
export class HttpExceptionProblemFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const context = host.switchToHttp();
    const request = context.getRequest<Request>();
    const response = context.getResponse<Response>();
    const status =
      exception instanceof HttpException ? exception.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;
    const raw = exception instanceof HttpException ? exception.getResponse() : undefined;
    const body = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
    const messages = Array.isArray(body.message) ? body.message : [];
    const detail =
      typeof body.message === 'string'
        ? body.message
        : status >= 500
          ? 'An unexpected error occurred.'
          : 'The request could not be completed.';

    const problem: ProblemResponse = {
      type: `https://skillbridge.local/problems/${this.slug(status)}`,
      title: this.title(status),
      status,
      detail,
      instance: request.originalUrl,
    };

    if (messages.length > 0) {
      problem.errors = messages.map((message: unknown) => ({
        message: typeof message === 'string' ? message : 'Invalid value.',
      }));
    }

    response.status(status).type('application/problem+json').json(problem);
  }

  private title(status: number): string {
    return status >= 500 ? 'Internal server error' : 'Request failed';
  }

  private slug(status: number): string {
    return status >= 500 ? 'internal-server-error' : 'request-error';
  }
}
