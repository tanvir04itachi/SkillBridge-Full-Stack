import { failSession } from '@/lib/session';

/** Asks for a new access token after a page load. The API client is loaded only when needed. */
export async function restoreSession(): Promise<void> {
  try {
    const { refreshSession } = await import('@/lib/api/client');
    await refreshSession();
  } catch (error) {
    failSession(error);
  }
}
