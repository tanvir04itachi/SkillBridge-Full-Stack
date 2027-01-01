'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { ButtonLink } from '@/components/ui/button';
import { SelectField } from '@/components/ui/field';
import { PagedList } from '@/components/ui/resource';
import { EmptyState } from '@/components/ui/states';
import { RequireSession } from '@/features/auth/require-session';
import { loadOwnJobs } from '@/lib/api/jobs.api';
import type { Job, JobStatus } from '@/lib/api/types';

import { useBudgetText, useDayText } from './job-card';

const STATUSES: JobStatus[] = [
  'DRAFT',
  'OPEN',
  'BIDDING_CLOSED',
  'AWARDED',
  'CLOSED',
  'EXPIRED',
  'CANCELLED',
];

function Row({ job }: { job: Job }) {
  const t = useTranslations('jobs');
  const budget = useBudgetText();
  const day = useDayText();
  const isChecking = job.status === 'DRAFT' && job.moderationStatus === 'PENDING';
  return (
    <li className="border-wall-deep grid grid-cols-1 gap-1 py-4 not-first:border-t-2">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6">
        <h2 className="min-w-0 text-xl break-words sm:text-xl">
          <Link href={`/jobs/${job.id}`} className="text-pen hover:underline">
            {job.title}
          </Link>
        </h2>
        <p className="font-semibold">{t(isChecking ? 'checking' : `statuses.${job.status}`)}</p>
      </div>
      <p>{budget(job)}</p>
      <p className="text-ink-soft">
        {t('cardDeadline', { date: day(job.deadlineAt), count: Number(job.bidCount) })}
      </p>
    </li>
  );
}

function List({ status }: { status?: JobStatus }) {
  const t = useTranslations('jobs');
  const [loadPage] = useState(() => (cursor?: string) => loadOwnJobs(status, cursor));
  return (
    <PagedList
      loadPage={loadPage}
      empty={<EmptyState title={t('ownEmptyTitle')} hint={t('ownEmptyHint')} />}
    >
      {(jobs) => (
        <ul className="bg-white px-6 py-2">
          {jobs.map((job) => (
            <Row key={job.id} job={job} />
          ))}
        </ul>
      )}
    </PagedList>
  );
}

function Jobs() {
  const t = useTranslations('jobs');
  const [status, setStatus] = useState('');
  return (
    <div className="grid grid-cols-1 gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="w-64 max-w-full">
          <SelectField
            label={t('status')}
            value={status}
            onChange={(event) => setStatus(event.target.value)}
          >
            <option value="">{t('anyStatus')}</option>
            {STATUSES.map((item) => (
              <option key={item} value={item}>
                {t(`statuses.${item}`)}
              </option>
            ))}
          </SelectField>
        </div>
        <ButtonLink href="/client/jobs/new">{t('post')}</ButtonLink>
      </div>
      <List key={status} status={(status || undefined) as JobStatus | undefined} />
    </div>
  );
}

export function OwnJobs() {
  return <RequireSession roles={['CLIENT']}>{() => <Jobs />}</RequireSession>;
}
