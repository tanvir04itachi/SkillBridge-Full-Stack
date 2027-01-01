import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { AuthSheet } from '@/features/auth/auth-sheet';
import { EmailForm } from '@/features/auth/email-form';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('auth'))('forgot.title') };
}

export default async function ForgotPasswordPage() {
  const t = await getTranslations('auth');
  return (
    <AuthSheet title={t('forgot.title')}>
      <p>{t('forgot.intro')}</p>
      <EmailForm
        action="forgot"
        submitLabel={t('forgot.submit')}
        done={{ title: t('forgot.doneTitle'), text: t('forgot.done') }}
      />
    </AuthSheet>
  );
}
