import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Suspense } from 'react';

import { AuthSheet } from '@/features/auth/auth-sheet';
import { ConfirmEmail } from '@/features/auth/confirm-email';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('auth'))('confirm.title') };
}

export default async function ConfirmEmailPage() {
  const t = await getTranslations('auth');
  return (
    <AuthSheet title={t('confirm.title')}>
      <Suspense>
        <ConfirmEmail />
      </Suspense>
    </AuthSheet>
  );
}
