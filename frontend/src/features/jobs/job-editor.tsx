'use client';

import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useCallback, useState } from 'react';

import { ButtonLink } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { Resource } from '@/components/ui/resource';
import { LoadingState } from '@/components/ui/states';
import { RequireSession } from '@/features/auth/require-session';
import { loadJob } from '@/lib/api/jobs.api';
import type { Job } from '@/lib/api/types';
import { useResource } from '@/lib/use-resource';

import { isEditable } from './editable';
import { addressOf, Screen } from './step-screen';
import { nextStep, type Step } from './steps';

// Each step is loaded when it is opened, to keep the page small (NFR-09).
const DescribeStep = dynamic(() => import('./describe-step').then((m) => m.DescribeStep), {
  loading: LoadingState,
});
const SkillsStep = dynamic(() => import('./skills-step').then((m) => m.SkillsStep), {
  loading: LoadingState,
});
const BudgetStep = dynamic(() => import('./budget-step').then((m) => m.BudgetStep), {
  loading: LoadingState,
});
const PublishStep = dynamic(() => import('./publish-step').then((m) => m.PublishStep), {
  loading: LoadingState,
});

function Steps({ loaded, asked }: { loaded: Job; asked?: Step }) {
  const t = useTranslations('jobForm');
  const router = useRouter();
  const [job, setJob] = useState(loaded);
  const step = asked ?? nextStep(job);
  const goTo = (next: Step) => (saved: Job) => {
    setJob(saved);
    router.push(addressOf(saved.id, next));
  };
  return (
    <Screen key={step} step={step} jobId={job.id}>
      {job.status === 'OPEN' && <Notice title={t('openHint')} />}
      {step === 'describe' && <DescribeStep job={job} onSaved={goTo('skills')} />}
      {step === 'skills' && <SkillsStep job={job} onSaved={goTo('budget')} />}
      {step === 'budget' && <BudgetStep job={job} onSaved={goTo('publish')} />}
      {step === 'publish' && <PublishStep job={job} onChanged={setJob} />}
    </Screen>
  );
}

function Loader({ id, step, userId }: { id: string; step?: Step; userId: string }) {
  const t = useTranslations('jobForm');
  const load = useCallback(() => loadJob(id), [id]);
  const { state, retry } = useResource(load);
  return (
    <Resource state={state} onRetry={retry}>
      {(job) =>
        job.clientId === userId && isEditable(job) ? (
          <Steps loaded={job} asked={step} />
        ) : (
          <Notice tone="error" title={t('notEditable')}>
            <ButtonLink href={`/jobs/${job.id}`} variant="secondary" className="mt-2">
              {t('seeJob')}
            </ButtonLink>
          </Notice>
        )
      }
    </Resource>
  );
}

export function JobEditor({ id, step }: { id: string; step?: Step }) {
  return (
    <RequireSession roles={['CLIENT']}>
      {(user) => <Loader id={id} step={step} userId={user.id} />}
    </RequireSession>
  );
}
