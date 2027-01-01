import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { NewJob } from '@/features/jobs/new-job';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('jobForm'))('newTitle') };
}

export default async function NewJobPage() {
  const t = await getTranslations('jobForm');
  return (
    <div className="mx-auto grid max-w-4xl grid-cols-1 gap-6 px-4 py-10 sm:px-6">
      <h1 className="text-3xl sm:text-4xl">{t('newTitle')}</h1>
      <p>{t('newIntro')}</p>
      <NewJob />
    </div>
  );
}
