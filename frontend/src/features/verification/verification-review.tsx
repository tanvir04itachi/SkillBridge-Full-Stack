'use client';

import { useFormatter, useTranslations } from 'next-intl';
import { useCallback } from 'react';

import { ButtonLink } from '@/components/ui/button';
import { Facts } from '@/components/ui/facts';
import { Notice } from '@/components/ui/notice';
import { Resource } from '@/components/ui/resource';
import { RequireSession } from '@/features/auth/require-session';
import { DecisionForm } from '@/features/review/decision-form';
import { DocumentViewer } from '@/features/review/document-viewer';
import type { StaffVerificationRequest } from '@/lib/api/types';
import {
  approveRequest,
  loadDocument,
  loadRequest,
  rejectRequest,
} from '@/lib/api/verification.api';
import { useResource } from '@/lib/use-resource';

function Outcome({ request }: { request: StaffVerificationRequest }) {
  const t = useTranslations('review');
  const isApproved = request.status === 'APPROVED';
  return (
    <div className="grid justify-items-start gap-4">
      <Notice
        tone={isApproved ? 'success' : 'info'}
        title={t(isApproved ? 'approvedTitle' : 'rejectedTitle')}
      >
        {request.rejectionReason && t('rejected', { reason: request.rejectionReason })}
      </Notice>
      <ButtonLink href="/admin/verification">{t('back')}</ButtonLink>
    </div>
  );
}

function Details({
  request,
  onDecided,
}: {
  request: StaffVerificationRequest;
  onDecided: () => Promise<void>;
}) {
  const t = useTranslations('review');
  const format = useFormatter();
  const name = request.student?.fullName ?? request.id;
  const sent = format.dateTime(new Date(request.submittedAt), {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  const graduation = request.graduationDate
    ? format.dateTime(new Date(request.graduationDate), { dateStyle: 'long' })
    : t('missing');
  return (
    <div className="grid gap-8">
      <h1 className="text-3xl break-words sm:text-4xl">{name}</h1>
      <Facts
        facts={[
          [t('university'), request.universityName ?? t('missing')],
          [t('studentId'), request.studentIdNumber],
          [t('graduation'), graduation],
          [t('email'), request.student?.email ?? t('missing')],
          [t('emailCheck'), t(request.domainMatch ? 'emailMatches' : 'emailOther')],
          [t('sent'), t('sentValue', { date: sent, attempt: request.attemptNumber })],
        ]}
      />
      <section className="grid gap-3 bg-white p-6">
        <h2>{t('documentTitle')}</h2>
        {request.hasDocument ? (
          <DocumentViewer
            load={() => loadDocument(request.id)}
            label={t('documentOf', { name })}
            showLabel={t('showDocument')}
            note={t('recorded')}
          />
        ) : (
          <p>{t('noDocument')}</p>
        )}
      </section>
      <section className="grid gap-4 bg-white p-6">
        <h2>{t('decisionTitle')}</h2>
        {request.status === 'PENDING' ? (
          <DecisionForm
            texts={{
              hint: t('approveHint'),
              confirmTitle: t('confirmTitle'),
              confirm: t('confirm', { name }),
              conflict: t('conflict'),
            }}
            approve={() => approveRequest(request.id)}
            reject={(reason) => rejectRequest(request.id, reason)}
            onDecided={onDecided}
          />
        ) : (
          <Outcome request={request} />
        )}
      </section>
    </div>
  );
}

function Review({ requestId }: { requestId: string }) {
  const load = useCallback(() => loadRequest(requestId), [requestId]);
  const { state, reload, retry } = useResource(load);
  return (
    <Resource state={state} onRetry={retry}>
      {(request) => <Details request={request} onDecided={reload} />}
    </Resource>
  );
}

export function VerificationReview({ requestId }: { requestId: string }) {
  return (
    <RequireSession roles={['MODERATOR', 'ADMIN']}>
      {() => <Review requestId={requestId} />}
    </RequireSession>
  );
}
