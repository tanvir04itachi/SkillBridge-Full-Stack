import { Injectable } from '@nestjs/common';
import { ThrottlerException, ThrottlerGuard } from '@nestjs/throttler';

/** Limits each authentication endpoint per IP address and per e-mail address (NFR-16). */
@Injectable()
export class AuthRateLimitGuard extends ThrottlerGuard {
  protected async throwThrottlingException(): Promise<void> {
    throw new ThrottlerException('Too many attempts. Wait one minute and try again.');
  }
}

/** The normalised e-mail in the request body, or null when the request has none. */
export function accountTracker(request: Record<string, unknown>): string | null {
  const email = (request.body as { email?: unknown } | undefined)?.email;
  return typeof email === 'string' && email.trim() ? email.trim().toLowerCase() : null;
}
