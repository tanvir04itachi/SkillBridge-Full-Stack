'use client';

import { useTranslations } from 'next-intl';
import type { ReactNode, SyntheticEvent } from 'react';

import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';

export function StepForm({
  failure,
  isSubmitting,
  onSubmit,
  children,
}: {
  failure: string | null;
  isSubmitting: boolean;
  onSubmit: (event: SyntheticEvent) => Promise<void>;
  children: ReactNode;
}) {
  const t = useTranslations('jobForm');
  return (
    <form noValidate onSubmit={onSubmit} className="grid grid-cols-1 gap-5">
      {failure && <Notice tone="error" title={failure} />}
      {children}
      <Button type="submit" isBusy={isSubmitting} className="w-fit">
        {t('next')}
      </Button>
    </form>
  );
}
