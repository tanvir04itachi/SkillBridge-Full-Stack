import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { OwnJobs } from '@/features/jobs/own-jobs';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('jobs'))('ownTitle') };
}

export default async function OwnJobsPage() {
  const t = await getTranslations('jobs');
  return (
    <div className="mx-auto grid max-w-4xl grid-cols-1 gap-6 px-4 py-10 sm:px-6">
      <h1 className="text-3xl sm:text-4xl">{t('ownTitle')}</h1>
      <OwnJobs />
    </div>
  );
}
