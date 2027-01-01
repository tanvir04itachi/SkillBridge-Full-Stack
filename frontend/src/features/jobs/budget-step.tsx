'use client';

import { useTranslations } from 'next-intl';

import { TextField } from '@/components/ui/field';
import { updateJob } from '@/lib/api/jobs.api';
import type { Job } from '@/lib/api/types';
import { useCheckedForm } from '@/lib/forms/use-checked-form';
import { parseMoney, toTaka } from '@/lib/money';
import { dayOf, endOfDay } from '@/lib/today';

import { StepForm } from './step-form';
import { useJobFailure } from './use-job-failure';

const loadRules = async () => (await import('./schemas')).budgetSchema;

export function BudgetStep({ job, onSaved }: { job: Job; onSaved: (job: Job) => void }) {
  const t = useTranslations('jobForm');
  const explain = useJobFailure();
  const savedDay = job.deadlineAt ? dayOf(new Date(job.deadlineAt)) : '';
  const { form, failure, isSubmitting, errorOf, onSubmit } = useCheckedForm(loadRules, {
    budgetMin: toTaka(job.budgetMinPoisha),
    budgetMax: toTaka(job.budgetMaxPoisha),
    deadline: savedDay,
  });
  const submit = onSubmit(async ({ budgetMin, budgetMax, deadline }) => {
    onSaved(
      await updateJob(job.id, {
        budgetMinPoisha: parseMoney(budgetMin) ?? undefined,
        budgetMaxPoisha: parseMoney(budgetMax) ?? undefined,
        // Keeps the exact time of a day that was not changed.
        ...(deadline !== savedDay && { deadlineAt: endOfDay(deadline) }),
      }),
    );
  }, explain);
  return (
    <StepForm failure={failure} isSubmitting={isSubmitting} onSubmit={submit}>
      <p>{t('budgetIntro')}</p>
      <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2">
        <TextField
          label={t('budgetMin')}
          inputMode="decimal"
          error={errorOf('budgetMin')}
          {...form.register('budgetMin')}
        />
        <TextField
          label={t('budgetMax')}
          inputMode="decimal"
          error={errorOf('budgetMax')}
          {...form.register('budgetMax')}
        />
      </div>
      <TextField
        label={t('deadline')}
        hint={t('deadlineHint')}
        type="date"
        error={errorOf('deadline')}
        {...form.register('deadline')}
      />
    </StepForm>
  );
}
