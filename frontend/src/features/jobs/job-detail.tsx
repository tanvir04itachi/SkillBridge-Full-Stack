'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useCallback } from 'react';

import { ButtonLink } from '@/components/ui/button';
import { Facts } from '@/components/ui/facts';
import { Notice } from '@/components/ui/notice';
import { Resource } from '@/components/ui/resource';
import { LoadingState } from '@/components/ui/states';
import { TrustLabel, useRatingText } from '@/features/profiles/reputation';
import { loadJob } from '@/lib/api/jobs.api';
import type { Job, User } from '@/lib/api/types';
import { useSession } from '@/lib/session';
import { useResource } from '@/lib/use-resource';

import { useBudgetText, useDayText } from './job-card';
import { JobFiles } from './job-files';
import { OwnerPanel } from './owner-panel';

function ClientBox({ client }: { client: Job['client'] }) {
  const t = useTranslations('jobs');
  const rating = useRatingText();
  return (
    <section className="grid grid-cols-1 gap-2 bg-white p-6">
      <h2>{t('client')}</h2>
      <p className="text-xl font-semibold break-words">{client.organizationName}</p>
      {/* Never "verified", because only the e-mail was checked (FR-08.2). */}
      <TrustLabel>{t('emailConfirmed')}</TrustLabel>
      <p>{rating(client.ratingAverage, client.ratingCount)}</p>
      <Link
        href={`/clients/${client.id}`}
        className="text-pen inline-flex min-h-11 w-fit items-center font-semibold underline"
      >
        {t('clientProfile')}
      </Link>
    </section>
  );
}

/** What a visitor or a student can do next. Other accounts cannot send bids. */
function BidHint({ job, user }: { job: Job; user: User | null }) {
  const t = useTranslations('jobs');
  if (job.status !== 'OPEN') return <Notice title={t(`visitor.${job.status}`)} />;
  if (!user) {
    return (
      <Notice title={t('visitor.guest')}>
        <ButtonLink href={`/login?next=${encodeURIComponent(`/jobs/${job.id}`)}`} className="mt-2">
          {t('visitor.logIn')}
        </ButtonLink>
      </Notice>
    );
  }
  return user.role === 'STUDENT' ? <Notice title={t('visitor.student')} /> : null;
}

function Detail({
  job,
  user,
  onChanged,
}: {
  job: Job;
  user: User | null;
  onChanged: () => Promise<void>;
}) {
  const t = useTranslations('jobs');
  const budget = useBudgetText();
  const day = useDayText();
  const facts: [string, string][] = [
    [t('budget'), budget(job)],
    [t('deadline'), day(job.deadlineAt)],
    [t('category'), job.categoryName ?? t('notSet')],
    [t('bids'), t('bidCount', { count: Number(job.bidCount) })],
    ...(job.publishedAt ? [[t('posted'), day(job.publishedAt)] as [string, string]] : []),
  ];
  return (
    <div className="grid grid-cols-1 gap-8">
      <h1 className="text-3xl break-words sm:text-4xl">{job.title}</h1>
      {user?.id === job.clientId ? (
        <OwnerPanel job={job} onChanged={onChanged} />
      ) : (
        <BidHint job={job} user={user} />
      )}
      <Facts facts={facts} />
      <section className="bg-white p-6">
        <h2>{t('description')}</h2>
        <p className="mt-3 break-words whitespace-pre-line">{job.description ?? t('notSet')}</p>
      </section>
      <section className="bg-white p-6">
        <h2>{t('skills')}</h2>
        {job.skills.length === 0 && <p className="mt-3">{t('notSet')}</p>}
        <ul className="mt-3 sm:columns-2">
          {job.skills.map(({ skillId, name, weight }) => (
            <li key={skillId} className="break-inside-avoid py-1">
              <span className="block font-semibold break-words">{name}</span>
              <span className="text-ink-soft">{t(`weights.${weight as 1 | 2 | 3 | 4 | 5}`)}</span>
            </li>
          ))}
        </ul>
      </section>
      {job.attachments.length > 0 && (
        <section className="grid grid-cols-1 gap-3 bg-white p-6">
          <h2>{t('files')}</h2>
          {!user && <p>{t('filesLogIn')}</p>}
          <JobFiles files={job.attachments} canOpen={user !== null} />
        </section>
      )}
      <ClientBox client={job.client} />
    </div>
  );
}

function Loader({ id, user }: { id: string; user: User | null }) {
  const load = useCallback(() => loadJob(id), [id]);
  const { state, reload, retry } = useResource(load);
  return (
    <Resource state={state} onRetry={retry}>
      {(job) => <Detail job={job} user={user} onChanged={reload} />}
    </Resource>
  );
}

/** Public. The owner also sees drafts, so the page waits until it is known who is looking. */
export function JobDetail({ id }: { id: string }) {
  const { status, user } = useSession();
  if (status === 'loading') return <LoadingState />;
  return <Loader key={user?.id} id={id} user={user} />;
}
