import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Suspense } from 'react';

import { AuthSheet } from '@/features/auth/auth-sheet';
import { RegisterForm } from '@/features/auth/register-form';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('auth'))('register.title') };
}

export default async function RegisterPage() {
  const t = await getTranslations('auth');
  return (
    <AuthSheet title={t('register.title')}>
      <Suspense>
        <RegisterForm />
      </Suspense>
    </AuthSheet>
  );
}
