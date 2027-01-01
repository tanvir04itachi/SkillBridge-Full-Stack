import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { PublicClient } from '@/features/profiles/public-client';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('publicProfile'))('clientTitle') };
}

export default async function PublicClientPage({
  params,
}: {
  params: Promise<{ clientId: string }>;
}) {
  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <PublicClient id={(await params).clientId} />
    </div>
  );
}
