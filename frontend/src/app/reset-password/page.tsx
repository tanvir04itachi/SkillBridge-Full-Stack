import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Suspense } from 'react';

import { AuthSheet } from '@/features/auth/auth-sheet';
import { ResetPasswordForm } from '@/features/auth/reset-password-form';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('auth'))('reset.title') };
}

export default async function ResetPasswordPage() {
  const t = await getTranslations('auth');
  return (
    <AuthSheet title={t('reset.title')}>
      <Suspense>
        <ResetPasswordForm />
      </Suspense>
    </AuthSheet>
  );
}
