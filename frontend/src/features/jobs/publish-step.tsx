'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { type ChangeEvent, useState } from 'react';

import { Button, ButtonLink, TextButton } from '@/components/ui/button';
import { Checkbox, FileField } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { attachFile, loadJob, publishJob, removeFile } from '@/lib/api/jobs.api';
import type { Job } from '@/lib/api/types';
import { useAction } from '@/lib/use-action';

import { useBudgetText, useDayText } from './job-card';
import { JobFiles } from './job-files';
import { useJobFailure } from './use-job-failure';

const MAX_FILES = 5;
const MAX_BYTES = 20 * 1024 * 1024;
const TYPES = 'image/*,.pdf,.docx,.xlsx,.pptx,.mp3,.mp4,.txt,.md,.csv';

/** Files are saved at once, because each one may be large. */
function Files({ job, onChanged }: { job: Job; onChanged: (job: Job) => void }) {
  const t = useTranslations('jobForm');
  const failures = useTranslations('jobs.failures');
  const explain = useJobFailure();
  const { run, isBusy, failure } = useAction();
  const [isTooLarge, setIsTooLarge] = useState(false);

  const add = async ({ target }: ChangeEvent<HTMLInputElement>) => {
    const file = target.files?.[0];
    if (!file) return;
    setIsTooLarge(file.size > MAX_BYTES);
    if (file.size <= MAX_BYTES) {
      await run(async () => onChanged(await attachFile(job.id, file)), explain);
    }
    // The same file can be chosen again after a mistake.
    target.value = '';
  };
  const remove = (fileId: string) =>
    run(async () => {
      await removeFile(fileId);
      onChanged(await loadJob(job.id));
    }, explain);

  return (
    <section className="grid grid-cols-1 gap-3">
      <h3>{t('filesTitle')}</h3>
      {job.attachments.length > 0 && (
        <JobFiles files={job.attachments} canOpen={false}>
          {({ fileId, name }) => (
            <TextButton
              isDanger
              isBusy={isBusy}
              aria-label={t('removeFile', { name })}
              onClick={() => remove(fileId)}
            >
              {t('remove')}
            </TextButton>
          )}
        </JobFiles>
      )}
      {failure && <Notice tone="error" title={failure} />}
      {job.attachments.length < MAX_FILES && (
        <FileField
          label={t('addFile')}
          hint={isBusy ? t('sending') : t('addFileHint', { max: MAX_FILES })}
          error={isTooLarge ? failures('fileSize') : undefined}
          accept={TYPES}
          disabled={isBusy}
          onChange={add}
        />
      )}
    </section>
  );
}

function Summary({ job }: { job: Job }) {
  const t = useTranslations('jobForm');
  const budget = useBudgetText();
  const day = useDayText();
  return (
    <div className="bg-wall p-4">
      <h3 className="break-words">{job.title}</h3>
      <p className="mt-1 break-words">
        {t('summary', {
          budget: budget(job),
          deadline: day(job.deadlineAt),
          skills: job.skills.map(({ name }) => name).join(', '),
        })}
      </p>
    </div>
  );
}

function PublishForm({ job }: { job: Job }) {
  const t = useTranslations('jobForm');
  const rules = useTranslations('validation');
  const router = useRouter();
  const explain = useJobFailure();
  const { run, isBusy, failure } = useAction();
  const [isConfirmed, setIsConfirmed] = useState(false);
  const [isMissing, setIsMissing] = useState(false);

  const publish = async () => {
    setIsMissing(!isConfirmed);
    if (!isConfirmed) return;
    if (await run(() => publishJob(job.id), explain)) router.push(`/jobs/${job.id}`);
  };
  return (
    <div className="grid grid-cols-1 gap-4">
      <section className="border-marigold border-l-6 pl-4">
        <h3>{t('integrityTitle')}</h3>
        <p className="mt-1">{t('integrity')}</p>
      </section>
      <Checkbox
        checked={isConfirmed}
        onChange={(event) => setIsConfirmed(event.target.checked)}
        error={isMissing && !isConfirmed ? rules('integrity') : undefined}
      >
        {t('confirm')}
      </Checkbox>
      {failure && <Notice tone="error" title={failure} />}
      <div className="flex flex-wrap gap-3">
        <Button isBusy={isBusy} onClick={publish}>
          {t('publish')}
        </Button>
        <ButtonLink href="/client/jobs" variant="secondary">
          {t('later')}
        </ButtonLink>
      </div>
    </div>
  );
}

/** The last look before everyone can read the job. An open job only needs its files here. */
export function PublishStep({ job, onChanged }: { job: Job; onChanged: (job: Job) => void }) {
  const t = useTranslations('jobForm');
  return (
    <div className="grid grid-cols-1 gap-6">
      <Summary job={job} />
      <Files job={job} onChanged={onChanged} />
      {job.status === 'DRAFT' ? (
        <PublishForm job={job} />
      ) : (
        <Notice tone="success" title={t('openSaved')}>
          <ButtonLink href={`/jobs/${job.id}`} className="mt-2">
            {t('seeJob')}
          </ButtonLink>
        </Notice>
      )}
    </div>
  );
}
