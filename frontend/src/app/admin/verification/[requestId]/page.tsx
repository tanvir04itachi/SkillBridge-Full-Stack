import type { Metadata } from 'next';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';

import { VerificationReview } from '@/features/verification/verification-review';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('review'))('title') };
}

export default async function VerificationReviewPage({
  params,
}: {
  params: Promise<{ requestId: string }>;
}) {
  const t = await getTranslations('review');
  return (
    <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6">
      <Link
        href="/admin/verification"
        className="text-pen mb-4 inline-flex min-h-11 items-center font-semibold underline"
      >
        {t('back')}
      </Link>
      <VerificationReview requestId={(await params).requestId} />
    </div>
  );
}
