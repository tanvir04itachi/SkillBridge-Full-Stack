import { useSyncExternalStore } from 'react';

import type { SessionResponse, User } from '@/lib/api/types';

export type Session =
  | { status: 'loading'; user: null }
  | { status: 'guest'; user: null }
  /** The backend could not say whether the session is valid, for example without a connection. */
  | { status: 'failed'; user: null; error: unknown }
  | { status: 'signed-in'; user: User };

/** Only remembers that a session may exist. It holds no secret. */
const HINT_KEY = 'skillbridge_signed_in';
const LOADING: Session = { status: 'loading', user: null };
const GUEST: Session = { status: 'guest', user: null };

/** The access token stays in memory, where other scripts and later visitors cannot find it. */
let accessToken: string | null = null;
let session: Session = LOADING;
const listeners = new Set<() => void>();

function change(next: Session, token: string | null): void {
  accessToken = token;
  session = next;
  listeners.forEach((listener) => listener());
}

export const getAccessToken = (): string | null => accessToken;

export function startSession({ accessToken: token, user }: SessionResponse): void {
  localStorage.setItem(HINT_KEY, '1');
  change({ status: 'signed-in', user }, token);
}

export function endSession(): void {
  localStorage.removeItem(HINT_KEY);
  change(GUEST, null);
}

/** Keeps a session that may still be valid, so the person can try again without logging in. */
export function failSession(error: unknown): void {
  if (session.status !== 'signed-in') change({ status: 'failed', user: null, error }, null);
}

export const waitForSession = (): void => change(LOADING, null);

/** Shows a newer state of the account, for example after a moderator's decision. */
export function updateUser(user: User): void {
  if (session.status === 'signed-in') change({ status: 'signed-in', user }, accessToken);
}

export const mayHaveSession = (): boolean => localStorage.getItem(HINT_KEY) !== null;

/** Signing out in one tab also signs out the others. Returns a function that stops listening. */
export function followOtherTabs(): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key === HINT_KEY && event.newValue === null) change(GUEST, null);
  };
  window.addEventListener('storage', onStorage);
  return () => window.removeEventListener('storage', onStorage);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useSession(): Session {
  return useSyncExternalStore(
    subscribe,
    () => session,
    () => LOADING,
  );
}
