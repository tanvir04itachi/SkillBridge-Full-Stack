import type { Job } from '@/lib/api/types';

/** A job can be changed as a draft, or while nobody has sent a bid (FR-11.4). */
export const isEditable = (job: Job): boolean =>
  (job.status === 'DRAFT' && job.moderationStatus !== 'PENDING') ||
  (job.status === 'OPEN' && Number(job.bidCount) === 0);
