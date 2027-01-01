import type { JobFilter } from '@/lib/api/jobs.api';
import { parseMoney } from '@/lib/money';
import { endOfDay } from '@/lib/today';

/** The filters as they are in the address, so that a search can be shared and reopened. */
export const QUERY_KEYS = [
  'q',
  'category',
  'skill',
  'min',
  'max',
  'before',
  'rating',
  'sort',
] as const;
export type JobQuery = Partial<Record<(typeof QUERY_KEYS)[number], string>>;

export const SORTS = ['newest', 'budget_desc', 'deadline', 'match_score'] as const;
export const RATINGS = ['3', '4', '4.5'] as const;

export type SearchParams = Record<string, string | string[] | undefined>;

export function toQuery(params: SearchParams): JobQuery {
  const query: JobQuery = {};
  for (const key of QUERY_KEYS) {
    const value = params[key];
    if (typeof value === 'string' && value.trim()) query[key] = value.trim();
  }
  return query;
}

/** Leaves out everything that is damaged, because anyone can change the address. */
export function toFilter(query: JobQuery, isStudent: boolean): JobFilter {
  const sort = SORTS.find((item) => item === query.sort);
  const rating = RATINGS.find((item) => item === query.rating);
  return {
    q: query.q && query.q.length > 1 ? query.q.slice(0, 100) : undefined,
    category: query.category,
    skillId: query.skill,
    minBudget: parseMoney(query.min ?? '') ?? undefined,
    maxBudget: parseMoney(query.max ?? '') ?? undefined,
    deadlineBefore:
      query.before && /^\d{4}-\d{2}-\d{2}$/.test(query.before) ? endOfDay(query.before) : undefined,
    clientRatingMin: rating && Number(rating),
    sort: sort === 'match_score' && !isStudent ? 'newest' : sort,
  };
}
