import { updateUser } from '@/lib/session';

import { connect } from './connect';
import type {
  Page,
  StaffVerificationRequest,
  University,
  User,
  VerificationRequest,
} from './types';

export interface VerificationInput {
  universityId: string;
  studentIdNumber: string;
  graduationDate: string;
  document: File;
}

/** Everything the page of the student needs. Also brings the account status up to date. */
export async function loadOwnVerification() {
  const api = await connect();
  const [me, current, universities] = await Promise.all([
    api.get<{ data: User }>('/me'),
    api.get<{ data: VerificationRequest | null }>('/me/verification-requests/current'),
    api.get<{ data: University[] }>('/universities'),
  ]);
  updateUser(me.data.data);
  return { request: current.data.data, universities: universities.data.data };
}

/** `rejectedId` names the rejected request that this one replaces. */
export async function sendVerification(
  input: VerificationInput,
  rejectedId: string | null,
): Promise<void> {
  const form = new FormData();
  form.set('universityId', input.universityId);
  form.set('studentIdNumber', input.studentIdNumber);
  form.set('graduationDate', input.graduationDate);
  form.set('document', input.document);
  const path = '/me/verification-requests';
  await (
    await connect()
  ).post(rejectedId ? `${path}/${rejectedId}/resubmit` : path, form, {
    // A photo of 10 MB needs more time than other requests.
    timeout: 120_000,
  });
}

const QUEUE = '/admin/verification-requests';

export async function loadQueue(cursor?: string): Promise<Page<StaffVerificationRequest>> {
  const api = await connect();
  return (await api.get<Page<StaffVerificationRequest>>(QUEUE, { params: { cursor } })).data;
}

export async function loadRequest(id: string): Promise<StaffVerificationRequest> {
  const api = await connect();
  return (await api.get<{ data: StaffVerificationRequest }>(`${QUEUE}/${encodeURIComponent(id)}`))
    .data.data;
}

/** Every call is recorded in the audit log, so call it only when somebody asks for it. */
export async function loadDocument(id: string): Promise<Blob> {
  const api = await connect();
  return (
    await api.get<Blob>(`${QUEUE}/${encodeURIComponent(id)}/document`, {
      responseType: 'blob',
      timeout: 120_000,
    })
  ).data;
}

export const approveRequest = async (id: string) =>
  (await connect()).post(`${QUEUE}/${encodeURIComponent(id)}/approve`);
export const rejectRequest = async (id: string, reason: string) =>
  (await connect()).post(`${QUEUE}/${encodeURIComponent(id)}/reject`, { reason });
