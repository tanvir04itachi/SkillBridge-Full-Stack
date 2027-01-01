'use client';

import Link from 'next/link';
import { useFormatter, useTranslations } from 'next-intl';

import { useRatingText } from '@/features/profiles/reputation';
import type { Job } from '@/lib/api/types';
import { formatMoney } from '@/lib/money';

export function useBudgetText() {
  const t = useTranslations('jobs');
  return ({ budgetMinPoisha: min, budgetMaxPoisha: max }: Job): string => {
    if (min === null || max === null) return t('notSet');
    if (min === max) return formatMoney(min);
    return t('budgetRange', { min: formatMoney(min), max: formatMoney(max) });
  };
}

export function useDayText() {
  const t = useTranslations('jobs');
  const format = useFormatter();
  return (moment: string | null): string =>
    moment ? format.dateTime(new Date(moment), { dateStyle: 'long' }) : t('notSet');
}

/** Why a job is high in the list. The weights are explained on "How it works" (SUS-04). */
function Match({ job }: { job: Job }) {
  const t = useTranslations('jobs');
  const factors = useTranslations('jobs.factors');
  const format = useFormatter();
  if (job.matchScore === undefined) return null;
  return (
    <p className="bg-marigold w-fit px-3 py-1">
      <span className="font-semibold">
        {t('match', { score: format.number(job.matchScore, { style: 'percent' }) })}
      </span>{' '}
      {t('matchReasons', {
        reasons: format.list((job.matchReasons ?? []).map(({ factor }) => factors(factor))),
      })}
    </p>
  );
}

/** One job in the public list, like a flyer on the wall. */
export function JobCard({ job }: { job: Job }) {
  const t = useTranslations('jobs');
  const budget = useBudgetText();
  const day = useDayText();
  const rating = useRatingText();
  const { client } = job;
  return (
    <article className="grid grid-cols-1 gap-2 bg-white p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 className="min-w-0 text-xl break-words sm:text-2xl">
          <Link href={`/jobs/${job.id}`} className="text-pen hover:underline">
            {job.title}
          </Link>
        </h2>
        <p className="font-semibold">{budget(job)}</p>
      </div>
      <Match job={job} />
      <p className="line-clamp-2 break-words">{job.description}</p>
      <p className="font-semibold break-words">{job.skills.map(({ name }) => name).join(', ')}</p>
      <p className="text-ink-soft break-words">
        {t('cardClient', {
          name: client.organizationName,
          rating: rating(client.ratingAverage, client.ratingCount),
        })}
      </p>
      <p className="text-ink-soft">
        {t('cardDeadline', { date: day(job.deadlineAt), count: Number(job.bidCount) })}
      </p>
    </article>
  );
}
