import { DAY_MS } from '@/common/utils/dates';

export const MATCH_WEIGHTS = {
  skills: 0.4,
  rating: 0.2,
  budget: 0.15,
  availability: 0.15,
  recency: 0.1,
};
export type MatchFactor = keyof typeof MATCH_WEIGHTS;

const NEUTRAL_RATING = 3.5;
const MIN_RATINGS = 3;
const NEUTRAL_BUDGET_FIT = 0.5;
const ACTIVE_DAYS = 7;
const INACTIVE_DAYS = 90;

export interface MatchJob {
  skills: Array<{ skillId: string; weight: number }>;
  budgetMinPoisha: number;
  budgetMaxPoisha: number;
}

export interface MatchStudent {
  skillIds: string[];
  ratingAverage: number;
  ratingCount: number;
  availabilityStatus: string;
  lastActiveAt: Date | null;
  /** Average amount of earlier bids, or null for a student who has never bid. */
  typicalBidPoisha: number | null;
}

export interface MatchResult {
  score: number;
  reasons: Array<{ factor: MatchFactor; text: string }>;
}

/** Transparent weighted score from 0 to 1, with the two strongest reasons (FR-14.2 to 14.5). */
export function scoreMatch(
  job: MatchJob,
  student: MatchStudent,
  now: Date = new Date(),
): MatchResult {
  const factors: Record<MatchFactor, number> = {
    skills: skillOverlap(job, student.skillIds),
    rating: (student.ratingCount < MIN_RATINGS ? NEUTRAL_RATING : student.ratingAverage) / 5,
    budget: budgetFit(job, student.typicalBidPoisha),
    availability: { AVAILABLE: 1, LIMITED: 0.5 }[student.availabilityStatus] ?? 0,
    recency: recency(student.lastActiveAt, now),
  };
  const contributions = (Object.keys(factors) as MatchFactor[])
    .map((factor) => ({ factor, value: factors[factor] * MATCH_WEIGHTS[factor] }))
    .sort((a, b) => b.value - a.value);
  const score = contributions.reduce((sum, item) => sum + item.value, 0);
  return {
    score: Math.round(score * 10_000) / 10_000,
    reasons: contributions
      .filter((item) => item.value > 0)
      .slice(0, 2)
      .map(({ factor }) => ({ factor, text: explain(factor, job, student) })),
  };
}

/** Weighted Jaccard similarity: shared skills divided by all skills of the job and the student. */
export function skillOverlap(job: MatchJob, studentSkillIds: string[]): number {
  const owned = new Set(studentSkillIds);
  const required = new Set(job.skills.map((skill) => skill.skillId));
  const shared = job.skills
    .filter((skill) => owned.has(skill.skillId))
    .reduce((sum, skill) => sum + skill.weight, 0);
  const all =
    job.skills.reduce((sum, skill) => sum + skill.weight, 0) +
    [...owned].filter((skillId) => !required.has(skillId)).length;
  return all === 0 ? 0 : shared / all;
}

function budgetFit(job: MatchJob, typicalBid: number | null): number {
  if (typicalBid === null) return NEUTRAL_BUDGET_FIT;
  if (typicalBid < job.budgetMinPoisha) return typicalBid / job.budgetMinPoisha;
  if (typicalBid > job.budgetMaxPoisha) return job.budgetMaxPoisha / typicalBid;
  return 1;
}

function recency(lastActiveAt: Date | null, now: Date): number {
  if (!lastActiveAt) return 0;
  const days = (now.getTime() - lastActiveAt.getTime()) / DAY_MS;
  const value = 1 - (days - ACTIVE_DAYS) / (INACTIVE_DAYS - ACTIVE_DAYS);
  return Math.min(1, Math.max(0, value));
}

function explain(factor: MatchFactor, job: MatchJob, student: MatchStudent): string {
  const matched = job.skills.filter((skill) => student.skillIds.includes(skill.skillId)).length;
  switch (factor) {
    case 'skills':
      return `Has ${matched} of ${job.skills.length} required skills`;
    case 'rating':
      return student.ratingCount < MIN_RATINGS
        ? 'New to SkillBridge, scored with a neutral rating'
        : `Rated ${student.ratingAverage.toFixed(1)} from ${student.ratingCount} reviews`;
    case 'budget':
      return student.typicalBidPoisha === null
        ? 'No earlier bids to compare with the budget'
        : 'Usual price is close to the budget';
    case 'availability':
      return student.availabilityStatus === 'AVAILABLE' ? 'Available now' : 'Partly available';
    case 'recency':
      return 'Active recently';
  }
}
