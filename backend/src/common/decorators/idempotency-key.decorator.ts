import {
  applyDecorators,
  BadRequestException,
  createParamDecorator,
  ExecutionContext,
} from '@nestjs/common';
import { ApiHeader, ApiResponse } from '@nestjs/swagger';
import { Request } from 'express';

export const IDEMPOTENCY_HEADER = 'Idempotency-Key';

/** Reads the header that every state-changing money request must send (FR-19.4). */
export const IdempotencyKey = createParamDecorator(
  (_data: unknown, context: ExecutionContext): string => {
    const key = context.switchToHttp().getRequest<Request>().header(IDEMPOTENCY_HEADER)?.trim();
    if (!key || !/^[\w:.-]{8,100}$/.test(key)) {
      throw new BadRequestException(
        'Send an Idempotency-Key header of 8 to 100 letters, digits, or . _ : - characters.',
      );
    }
    return key;
  },
);

export function MoneyOperation() {
  return applyDecorators(
    ApiHeader({
      name: IDEMPOTENCY_HEADER,
      required: true,
      description: 'A new unique value for each action. Repeating it returns the first outcome.',
    }),
    ApiResponse({ status: 409, description: 'The current state does not allow this.' }),
  );
}
