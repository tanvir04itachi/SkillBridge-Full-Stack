import { endSession, startSession } from '@/lib/session';

import { connect } from './connect';
import type { DeviceSession, Role, SessionResponse } from './types';

export interface RegisterInput {
  role: Extract<Role, 'STUDENT' | 'CLIENT'>;
  email: string;
  password: string;
  fullName: string;
  organizationName?: string;
  acceptedPolicies: boolean;
}

export async function login(input: {
  email: string;
  password: string;
  twoFactorCode?: string;
}): Promise<void> {
  const { data } = await (await connect()).post<{ data: SessionResponse }>('/auth/login', input);
  startSession(data.data);
}

export async function logout(): Promise<void> {
  await (await connect()).post('/auth/logout');
  endSession();
}

export const register = async (input: RegisterInput) =>
  (await connect()).post('/auth/register', input);
export const confirmEmail = async (token: string) =>
  (await connect()).post('/auth/confirm-email', { token });
export const resendConfirmation = async (email: string) =>
  (await connect()).post('/auth/resend-confirmation', { email });
export const forgotPassword = async (email: string) =>
  (await connect()).post('/auth/forgot-password', { email });
export const resetPassword = async (token: string, password: string) =>
  (await connect()).post('/auth/reset-password', { token, password });

export async function listSessions(): Promise<DeviceSession[]> {
  return (await (await connect()).get<{ data: DeviceSession[] }>('/auth/sessions')).data.data;
}

export const endDeviceSession = async (id: string) =>
  (await connect()).delete(`/auth/sessions/${id}`);

export async function endAllSessions(): Promise<void> {
  await (await connect()).delete('/auth/sessions');
  endSession();
}
