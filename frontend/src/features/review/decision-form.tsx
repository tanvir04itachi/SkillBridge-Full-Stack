'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { TextArea } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { toFailure } from '@/lib/api/errors';
import { useCheckedForm } from '@/lib/forms/use-checked-form';
import { useAction } from '@/lib/use-action';

const loadRules = async () => (await import('./schemas')).rejectionSchema;

export interface DecisionTexts {
  /** What approving does. */
  hint: string;
  confirmTitle: string;
  confirm: string;
  /** Somebody else decided first, or the data no longer allows it. */
  conflict: string;
}

/** Approve, or reject with a reason. Used for students, skills and certificates. */
export function DecisionForm({
  texts,
  approve,
  reject,
  onDecided,
}: {
  texts: DecisionTexts;
  approve: () => Promise<unknown>;
  reject: (reason: string) => Promise<unknown>;
  onDecided: () => Promise<void>;
}) {
  const t = useTranslations('review');
  const [isAsking, setIsAsking] = useState(false);
  const approval = useAction();
  const { form, failure, isSubmitting, errorOf, onSubmit } = useCheckedForm(loadRules, {
    reason: '',
  });
  const explain = (error: unknown) => (toFailure(error).status === 409 ? texts.conflict : null);

  const confirm = async () => {
    await approval.run(async () => {
      await approve();
      await onDecided();
    }, explain);
    setIsAsking(false);
  };
  const submit = onSubmit(async ({ reason }) => {
    await reject(reason);
    await onDecided();
  }, explain);

  const shownFailure = approval.failure ?? failure;
  return (
    <div className="grid gap-8 sm:grid-cols-2">
      {shownFailure && (
        <div className="sm:col-span-2">
          <Notice tone="error" title={shownFailure} />
        </div>
      )}
      <section className="grid content-start justify-items-start gap-3">
        <h3>{t('approveTitle')}</h3>
        <p>{texts.hint}</p>
        <Button onClick={() => setIsAsking(true)}>{t('approve')}</Button>
      </section>
      <form noValidate onSubmit={submit} className="grid gap-3">
        <h3>{t('rejectTitle')}</h3>
        <TextArea
          label={t('reason')}
          hint={t('reasonHint')}
          error={errorOf('reason')}
          {...form.register('reason')}
        />
        <Button type="submit" variant="danger" isBusy={isSubmitting}>
          {t('reject')}
        </Button>
      </form>
      {isAsking && (
        <ConfirmDialog
          title={texts.confirmTitle}
          message={texts.confirm}
          confirmLabel={t('approve')}
          variant="primary"
          isBusy={approval.isBusy}
          onConfirm={confirm}
          onClose={() => setIsAsking(false)}
        />
      )}
    </div>
  );
}
