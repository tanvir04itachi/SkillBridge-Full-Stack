'use client';

import { useFormatter, useTranslations } from 'next-intl';

import { Notice } from '@/components/ui/notice';
import { Resource } from '@/components/ui/resource';
import { RequireSession } from '@/features/auth/require-session';
import type { University, User, VerificationRequest } from '@/lib/api/types';
import { loadOwnVerification } from '@/lib/api/verification.api';
import { useResource } from '@/lib/use-resource';

import { VerificationForm } from './verification-form';

interface Props {
  user: User;
  request: VerificationRequest | null;
  universities: University[];
  onSent: () => Promise<void>;
}

/** Shows the one thing that a student can do or wait for now. */
function CurrentStep({ user, request, universities, onSent }: Props) {
  const t = useTranslations('verification');
  const format = useFormatter();
  const form = <VerificationForm previous={request} universities={universities} onSent={onSent} />;
  const day = (value: string) => format.dateTime(new Date(value), { dateStyle: 'long' });

  if (request?.status === 'PENDING') {
    return (
      <Notice title={t('pendingTitle')}>
        {t('pending', { date: day(request.submittedAt), id: request.studentIdNumber })}
      </Notice>
    );
  }
  if (user.status === 'REJECTED') {
    return (
      <>
        <Notice tone="error" title={t('rejectedTitle')}>
          <p>{t('reason', { reason: request?.rejectionReason ?? '' })}</p>
          <p>{t('rejected')}</p>
        </Notice>
        {form}
      </>
    );
  }
  if (user.status === 'PENDING_VERIFICATION') {
    return (
      <>
        {request ? (
          <Notice title={t('againTitle')}>{t('again')}</Notice>
        ) : (
          <p className="text-xl">{t('intro')}</p>
        )}
        {form}
      </>
    );
  }
  if (user.status === 'ACTIVE') {
    return (
      <Notice tone="success" title={t('approvedTitle')}>
        {request?.graduationDate && t('approved', { date: day(request.graduationDate) })}
      </Notice>
    );
  }
  return <Notice title={t('closedTitle')}>{t('closed')}</Notice>;
}

function OwnVerification({ user }: { user: User }) {
  const { state, reload, retry } = useResource(loadOwnVerification);
  return (
    <Resource state={state} onRetry={retry}>
      {(data) => <CurrentStep user={user} onSent={reload} {...data} />}
    </Resource>
  );
}

export function StudentVerification() {
  return (
    <RequireSession roles={['STUDENT']}>{(user) => <OwnVerification user={user} />}</RequireSession>
  );
}
