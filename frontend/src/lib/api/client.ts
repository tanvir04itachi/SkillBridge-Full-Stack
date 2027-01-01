import axios, { AxiosError, type InternalAxiosRequestConfig } from 'axios';

import { endSession, getAccessToken, startSession } from '@/lib/session';

import type { SessionResponse } from './types';

const baseURL = `${process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000'}/api/v1`;

/** Sends the refresh cookie, which scripts cannot read. */
export const api = axios.create({ baseURL, withCredentials: true, timeout: 15_000 });

let refreshing: Promise<boolean> | undefined;

async function requestNewToken(): Promise<boolean> {
  try {
    const { data } = await axios.post<{ data: SessionResponse }>(`${baseURL}/auth/refresh`, null, {
      withCredentials: true,
      timeout: 15_000,
    });
    startSession(data.data);
    return true;
  } catch {
    endSession();
    return false;
  }
}

/**
 * Gets a new access token. A refresh token works once, and using it twice closes the session, so
 * only one request may run at a time: in this tab, and through the lock in every other tab.
 */
export function refreshSession(): Promise<boolean> {
  refreshing ??= Promise.resolve(
    navigator.locks
      ? navigator.locks.request('skillbridge-refresh', requestNewToken)
      : requestNewToken(),
  ).finally(() => {
    refreshing = undefined;
  });
  return refreshing;
}

api.interceptors.request.use((config) => {
  const token = getAccessToken();
  if (token) config.headers.set('Authorization', `Bearer ${token}`);
  return config;
});

api.interceptors.response.use(undefined, async (error: AxiosError) => {
  const request = error.config as (InternalAxiosRequestConfig & { isRetry?: boolean }) | undefined;
  const isExpired = error.response?.status === 401 && getAccessToken() !== null;
  if (!request || !isExpired || request.isRetry) throw error;
  request.isRetry = true;
  if (!(await refreshSession())) throw error;
  return api(request);
});
