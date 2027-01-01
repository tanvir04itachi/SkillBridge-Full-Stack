import { useTranslations } from 'next-intl';

import { ButtonLink } from '@/components/ui/button';

export default function NotFound() {
  const t = useTranslations('errors');
  return (
    <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
      <h1>{t('notFoundTitle')}</h1>
      <p className="my-5">{t('notFound')}</p>
      <ButtonLink href="/">{t('goHome')}</ButtonLink>
    </div>
  );
}
