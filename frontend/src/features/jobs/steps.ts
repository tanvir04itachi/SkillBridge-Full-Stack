import type { Job } from '@/lib/api/types';

/** Four screens at most (NFR-02). */
export const STEPS = ['describe', 'skills', 'budget', 'publish'] as const;
export type Step = (typeof STEPS)[number];

/** The first part that still needs work, so that a draft opens where it was left. */
export function nextStep(job: Job): Step {
  if (!job.description) return 'describe';
  if (!job.categoryId || job.skills.length === 0) return 'skills';
  const isDue = !job.deadlineAt || new Date(job.deadlineAt) <= new Date();
  return !job.budgetMinPoisha || !job.budgetMaxPoisha || isDue ? 'budget' : 'publish';
}
