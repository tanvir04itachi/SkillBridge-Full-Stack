import { NextFunction, Request, Response } from 'express';
import { randomUUID } from 'node:crypto';

export const CORRELATION_HEADER = 'x-correlation-id';
const SAFE_ID = /^[A-Za-z0-9._-]{1,100}$/;

/** Runs before guards, so rejected requests and unknown routes also carry the header (API-07). */
export function correlationIdMiddleware(
  request: Request,
  response: Response,
  next: NextFunction,
): void {
  const supplied = request.header(CORRELATION_HEADER);
  const correlationId = supplied && SAFE_ID.test(supplied) ? supplied : randomUUID();
  request.headers[CORRELATION_HEADER] = correlationId;
  response.setHeader('X-Correlation-Id', correlationId);
  next();
}
