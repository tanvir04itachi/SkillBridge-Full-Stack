import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { JobDetail } from '@/features/jobs/job-detail';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('jobs'))('detailTitle') };
}

export default async function JobPage({ params }: { params: Promise<{ jobId: string }> }) {
  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <JobDetail id={(await params).jobId} />
    </div>
  );
}
