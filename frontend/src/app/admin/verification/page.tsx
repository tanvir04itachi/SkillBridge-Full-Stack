import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { VerificationQueue } from '@/features/verification/verification-queue';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('queue'))('title') };
}

export default async function VerificationQueuePage() {
  const t = await getTranslations('queue');
  return (
    <div className="mx-auto grid max-w-4xl grid-cols-1 gap-6 px-4 py-10 sm:px-6">
      <h1 className="text-3xl sm:text-4xl">{t('title')}</h1>
      <p>{t('intro')}</p>
      <VerificationQueue />
    </div>
  );
}
