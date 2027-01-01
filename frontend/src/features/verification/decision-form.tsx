'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { TextArea } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { toFailure, useFailureText } from '@/lib/api/errors';
import { approveRequest, rejectRequest } from '@/lib/api/verification.api';
import { useCheckedForm } from '@/lib/forms/use-checked-form';

const loadRules = async () => (await import('./schemas')).rejectionSchema;

export function DecisionForm({
  requestId,
  name,
  onDecided,
}: {
  requestId: string;
  name: string;
  onDecided: () => Promise<void>;
}) {
  const t = useTranslations('review');
  const toText = useFailureText();
  const [isAsking, setIsAsking] = useState(false);
  const [isApproving, setIsApproving] = useState(false);
  const [approveFailure, setApproveFailure] = useState<string | null>(null);
  const { form, failure, isSubmitting, errorOf, onSubmit } = useCheckedForm(loadRules, {
    reason: '',
  });
  /** Somebody else may have decided, or the graduation date has passed. */
  const explain = (error: unknown) => (toFailure(error).status === 409 ? t('conflict') : null);

  const approve = async () => {
    setIsApproving(true);
    setApproveFailure(null);
    try {
      await approveRequest(requestId);
      await onDecided();
    } catch (error) {
      setApproveFailure(explain(error) ?? toText(error));
    } finally {
      setIsApproving(false);
      setIsAsking(false);
    }
  };
  const reject = onSubmit(async ({ reason }) => {
    await rejectRequest(requestId, reason);
    await onDecided();
  }, explain);

  return (
    <div className="grid gap-8 sm:grid-cols-2">
      {(approveFailure ?? failure) && (
        <div className="sm:col-span-2">
          <Notice tone="error" title={(approveFailure ?? failure)!} />
        </div>
      )}
      <section className="grid content-start justify-items-start gap-3">
        <h3>{t('approveTitle')}</h3>
        <p>{t('approveHint')}</p>
        <Button onClick={() => setIsAsking(true)}>{t('approve')}</Button>
      </section>
      <form noValidate onSubmit={reject} className="grid gap-3">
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
          title={t('confirmTitle')}
          message={t('confirm', { name })}
          confirmLabel={t('approve')}
          variant="primary"
          isBusy={isApproving}
          onConfirm={approve}
          onClose={() => setIsAsking(false)}
        />
      )}
    </div>
  );
}
