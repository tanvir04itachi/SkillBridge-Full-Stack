'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { Button, ButtonLink } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Notice } from '@/components/ui/notice';
import { cancelJob, closeBidding } from '@/lib/api/jobs.api';
import type { Job } from '@/lib/api/types';
import { useAction } from '@/lib/use-action';

import { isEditable } from './editable';
import { useJobFailure } from './use-job-failure';

const ACTIONS = { close: closeBidding, cancel: cancelJob };
type Action = keyof typeof ACTIONS;

function stateOf(job: Job) {
  const { status, moderationStatus } = job;
  if (job.isHidden) return 'HIDDEN';
  if (status === 'OPEN' && !isEditable(job)) return 'HAS_BIDS';
  if (status !== 'DRAFT') return status;
  if (moderationStatus === 'PENDING') return 'CHECKING';
  return moderationStatus === 'REJECTED' ? 'REFUSED' : 'DRAFT';
}

/** What the owner can do with the job now. */
export function OwnerPanel({ job, onChanged }: { job: Job; onChanged: () => Promise<void> }) {
  const t = useTranslations('jobs.owner');
  const explain = useJobFailure();
  const { run, isBusy, failure } = useAction();
  const [asked, setAsked] = useState<Action | null>(null);
  const canCancel = ['DRAFT', 'OPEN', 'BIDDING_CLOSED'].includes(job.status);

  const confirm = async (action: Action) => {
    await run(async () => {
      await ACTIONS[action](job.id);
      await onChanged();
    }, explain);
    setAsked(null);
  };

  return (
    <div className="grid grid-cols-1 gap-3">
      {failure && <Notice tone="error" title={failure} />}
      <Notice title={t(`states.${stateOf(job)}`)}>
        {canCancel && (
          <div className="mt-2 flex flex-wrap gap-3">
            {isEditable(job) && (
              <ButtonLink
                href={`/client/jobs/${job.id}/edit`}
                variant={job.status === 'DRAFT' ? 'primary' : 'secondary'}
              >
                {t(job.status === 'DRAFT' ? 'finish' : 'edit')}
              </ButtonLink>
            )}
            {job.status === 'OPEN' && (
              <Button variant="secondary" onClick={() => setAsked('close')}>
                {t('close')}
              </Button>
            )}
            <Button variant="danger" onClick={() => setAsked('cancel')}>
              {t('cancel')}
            </Button>
          </div>
        )}
      </Notice>
      {asked && (
        <ConfirmDialog
          title={t(`confirm.${asked}Title`)}
          message={t(`confirm.${asked}`, { title: job.title })}
          confirmLabel={t(asked)}
          isBusy={isBusy}
          onConfirm={() => confirm(asked)}
          onClose={() => setAsked(null)}
        />
      )}
    </div>
  );
}
