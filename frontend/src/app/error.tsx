'use client';

import { useTranslations } from 'next-intl';

import { Button } from '@/components/ui/button';

export default function ErrorPage({ reset }: { reset: () => void }) {
  const t = useTranslations();
  return (
    <div role="alert" className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
      <h1>{t('errors.pageTitle')}</h1>
      <p className="my-5">{t('errors.server')}</p>
      <Button onClick={reset}>{t('common.tryAgain')}</Button>
    </div>
  );
}
