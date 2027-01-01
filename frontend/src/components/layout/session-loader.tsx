'use client';

import { useEffect } from 'react';

import { endSession, followOtherTabs, getAccessToken, mayHaveSession } from '@/lib/session';

async function restoreSession(): Promise<void> {
  try {
    const { refreshSession } = await import('@/lib/api/client');
    await refreshSession();
  } catch {
    endSession();
  }
}

/** Restores the session after a page load. Visitors who never signed in cause no request. */
export function SessionLoader() {
  useEffect(() => {
    if (!mayHaveSession()) endSession();
    else if (!getAccessToken()) void restoreSession();
    return followOtherTabs();
  }, []);
  return null;
}
