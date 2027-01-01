'use client';

import { useTranslations } from 'next-intl';

import { TextArea, TextField } from '@/components/ui/field';
import { createJob, updateJob } from '@/lib/api/jobs.api';
import type { Job } from '@/lib/api/types';
import { useCheckedForm } from '@/lib/forms/use-checked-form';

import { StepForm } from './step-form';
import { useJobFailure } from './use-job-failure';

const loadRules = async () => (await import('./schemas')).describeSchema;

/** Saves a new job as a draft, or changes the text of an existing one. */
export function DescribeStep({ job, onSaved }: { job?: Job; onSaved: (job: Job) => void }) {
  const t = useTranslations('jobForm');
  const explain = useJobFailure();
  const { form, failure, isSubmitting, errorOf, onSubmit } = useCheckedForm(loadRules, {
    title: job?.title ?? '',
    description: job?.description ?? '',
  });
  const submit = onSubmit(async (values) => {
    // Sending the same text again would undo the approval of a moderator.
    const isSame = values.title === job?.title && values.description === job.description;
    if (job && isSame) onSaved(job);
    else onSaved(await (job ? updateJob(job.id, values) : createJob(values)));
  }, explain);
  return (
    <StepForm failure={failure} isSubmitting={isSubmitting} onSubmit={submit}>
      <TextField
        label={t('title')}
        hint={t('titleHint')}
        error={errorOf('title')}
        {...form.register('title')}
      />
      <TextArea
        label={t('description')}
        hint={t('descriptionHint')}
        rows={9}
        error={errorOf('description')}
        {...form.register('description')}
      />
    </StepForm>
  );
}
