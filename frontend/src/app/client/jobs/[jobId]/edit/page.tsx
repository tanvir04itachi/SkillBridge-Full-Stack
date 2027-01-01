import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { JobEditor } from '@/features/jobs/job-editor';
import type { SearchParams } from '@/features/jobs/query';
import { STEPS } from '@/features/jobs/steps';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('jobForm'))('editTitle') };
}

export default async function EditJobPage({
  params,
  searchParams,
}: {
  params: Promise<{ jobId: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const t = await getTranslations('jobForm');
  const { step } = await searchParams;
  return (
    <div className="mx-auto grid max-w-4xl grid-cols-1 gap-6 px-4 py-10 sm:px-6">
      <h1 className="text-3xl sm:text-4xl">{t('editTitle')}</h1>
      <JobEditor id={(await params).jobId} step={STEPS.find((item) => item === step)} />
    </div>
  );
}
