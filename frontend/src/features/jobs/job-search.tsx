'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { PagedList } from '@/components/ui/resource';
import { EmptyState, LoadingState } from '@/components/ui/states';
import { type JobFilter, searchJobs } from '@/lib/api/jobs.api';
import { useSession } from '@/lib/session';

import { JobCard } from './job-card';
import { JobFilters } from './job-filters';
import { type JobQuery, toFilter } from './query';

function Results({ filter }: { filter: JobFilter }) {
  const t = useTranslations('jobs');
  const [loadPage] = useState(() => (cursor?: string) => searchJobs(filter, cursor));
  return (
    <PagedList
      loadPage={loadPage}
      empty={<EmptyState title={t('emptyTitle')} hint={t('emptyHint')} />}
    >
      {(jobs) => (
        <ul className="grid grid-cols-1 gap-4">
          {jobs.map((job) => (
            <li key={job.id}>
              <JobCard job={job} />
            </li>
          ))}
        </ul>
      )}
    </PagedList>
  );
}

/** Everyone may search. A signed-in student can also sort by how well a job fits. */
export function JobSearch({ query }: { query: JobQuery }) {
  const { status, user } = useSession();
  if (status === 'loading') return <LoadingState />;
  const isStudent = user?.role === 'STUDENT';
  const filter = toFilter(query, isStudent);
  const key = JSON.stringify(query);
  return (
    <>
      <JobFilters key={`filters ${key}`} query={query} isStudent={isStudent} />
      <Results key={`${key} ${isStudent}`} filter={filter} />
    </>
  );
}
