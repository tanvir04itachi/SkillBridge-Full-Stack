'use client';

import { useEffect } from 'react';

import { restoreSession } from '@/lib/restore-session';
import { endSession, followOtherTabs, getAccessToken, mayHaveSession } from '@/lib/session';

/** Restores the session after a page load. Visitors who never signed in cause no request. */
export function SessionLoader() {
  useEffect(() => {
    if (!mayHaveSession()) endSession();
    else if (!getAccessToken()) void restoreSession();
    return followOtherTabs();
  }, []);
  return null;
}
