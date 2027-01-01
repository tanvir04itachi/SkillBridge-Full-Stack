'use client';

import { useTranslations } from 'next-intl';

import { Button } from './button';
import { Notice } from './notice';

export function LoadingState() {
  const t = useTranslations('common');
  return (
    <p role="status" className="text-ink-soft py-6">
      {t('loading')}
    </p>
  );
}

export function EmptyState({ title, hint }: { title: string; hint: string }) {
  return (
    <div className="border-wall-deep border-2 border-dashed p-6">
      <p className="font-semibold">{title}</p>
      <p className="text-ink-soft">{hint}</p>
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  const t = useTranslations('common');
  return (
    <Notice tone="error" title={message}>
      <Button variant="secondary" onClick={onRetry} className="mt-2">
        {t('tryAgain')}
      </Button>
    </Notice>
  );
}
