import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { JobSearch } from '@/features/jobs/job-search';
import { type SearchParams, toQuery } from '@/features/jobs/query';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('jobs'))('listTitle') };
}

export default async function JobsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const t = await getTranslations('jobs');
  return (
    <div className="mx-auto grid max-w-4xl grid-cols-1 gap-6 px-4 py-10 sm:px-6">
      <h1 className="text-3xl sm:text-4xl">{t('listTitle')}</h1>
      <JobSearch query={toQuery(await searchParams)} />
    </div>
  );
}
