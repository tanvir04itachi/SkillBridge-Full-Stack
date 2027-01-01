import { connect } from './connect';
import type { Job, JobStatus, Page } from './types';

export interface JobFilter {
  q?: string;
  category?: string;
  skillId?: string;
  minBudget?: number;
  maxBudget?: number;
  deadlineBefore?: string;
  clientRatingMin?: number;
  sort?: 'newest' | 'budget_desc' | 'deadline' | 'match_score';
}

export interface JobChanges {
  title?: string;
  description?: string;
  categoryId?: string;
  skills?: { skillId: string; weight: number }[];
  budgetMinPoisha?: number;
  budgetMaxPoisha?: number;
  deadlineAt?: string;
}

type Answer = { data: Job };

export async function searchJobs(filter: JobFilter, cursor?: string): Promise<Page<Job>> {
  const api = await connect();
  return (await api.get<Page<Job>>('/jobs', { params: { ...filter, cursor } })).data;
}

export async function loadOwnJobs(status?: JobStatus, cursor?: string): Promise<Page<Job>> {
  const api = await connect();
  return (await api.get<Page<Job>>('/me/jobs', { params: { status, cursor } })).data;
}

export async function loadJob(id: string): Promise<Job> {
  return (await (await connect()).get<Answer>(`/jobs/${encodeURIComponent(id)}`)).data.data;
}

export async function createJob(changes: JobChanges): Promise<Job> {
  return (await (await connect()).post<Answer>('/jobs', changes)).data.data;
}

export async function updateJob(id: string, changes: JobChanges): Promise<Job> {
  return (await (await connect()).patch<Answer>(`/jobs/${id}`, changes)).data.data;
}

export const publishJob = async (id: string) =>
  (await connect()).post(`/jobs/${id}/publish`, { academicIntegrityConfirmed: true });
export const closeBidding = async (id: string) =>
  (await connect()).post(`/jobs/${id}/close-bidding`);
export const cancelJob = async (id: string) => (await connect()).post(`/jobs/${id}/cancel`);

export async function attachFile(id: string, file: File): Promise<Job> {
  const form = new FormData();
  form.set('files', file);
  const api = await connect();
  return (await api.post<Answer>(`/jobs/${id}/attachments`, form, { timeout: 120_000 })).data.data;
}

export const removeFile = async (fileId: string) => (await connect()).delete(`/files/${fileId}`);
