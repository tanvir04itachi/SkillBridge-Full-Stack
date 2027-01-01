import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Suspense } from 'react';

import { AuthSheet } from '@/features/auth/auth-sheet';
import { LoginForm } from '@/features/auth/login-form';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('auth'))('login.title') };
}

export default async function LoginPage() {
  const t = await getTranslations('auth');
  return (
    <AuthSheet title={t('login.title')}>
      <Suspense>
        <LoginForm />
      </Suspense>
    </AuthSheet>
  );
}
