'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { Button, ButtonLink } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { SelectField, TextArea, TextField } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { Resource } from '@/components/ui/resource';
import { RequireSession } from '@/features/auth/require-session';
import { toFailure } from '@/lib/api/errors';
import { loadStudentEditor, saveStudent, type StudentChanges } from '@/lib/api/profile.api';
import type { StudentProfile, University, User } from '@/lib/api/types';
import { orNull } from '@/lib/forms/or-null';
import { useCheckedForm } from '@/lib/forms/use-checked-form';
import { today } from '@/lib/today';
import { useAction } from '@/lib/use-action';
import { useResource } from '@/lib/use-resource';

const loadRules = async () => (await import('./schemas')).studentSchema;

interface Props {
  user: User;
  profile: StudentProfile;
  universities: University[];
  onSaved: () => Promise<void>;
}
interface Pending {
  fullName: string | null;
  changes: StudentChanges;
}

function Editor({ user, profile, universities, onSaved }: Props) {
  const t = useTranslations('profile');
  const [asked, setAsked] = useState<Pending | null>(null);
  const [isSaved, setIsSaved] = useState(false);
  const confirmation = useAction();
  const { form, failure, isSubmitting, errorOf, onSubmit } = useCheckedForm(loadRules, {
    fullName: user.fullName,
    universityId: profile.universityId ?? '',
    graduationDate: profile.graduationDate ?? '',
    programme: profile.programme ?? '',
    batch: profile.batch ?? '',
    biography: profile.biography ?? '',
    portfolioUrl: profile.portfolioUrl ?? '',
    availabilityStatus: profile.availabilityStatus,
  });
  // Before and after that, the university and date come from the verification itself.
  const mayChangeStudies = user.status === 'ACTIVE';

  const save = async ({ fullName, changes }: Pending) => {
    await saveStudent(fullName, changes);
    await onSaved();
    setIsSaved(true);
  };
  const explain = (error: unknown) =>
    toFailure(error).fields.includes('portfolioUrl') ? t('urlRefused') : null;

  const submit = onSubmit(async ({ fullName, universityId, graduationDate, ...values }) => {
    setIsSaved(false);
    const newUniversity = universityId !== (profile.universityId ?? '') && universityId;
    const newDate = graduationDate !== (profile.graduationDate ?? '') && graduationDate;
    if (newDate && newDate <= today()) {
      form.setError('graduationDate', { message: 'futureDate' }, { shouldFocus: true });
      return;
    }
    const pending: Pending = {
      fullName: fullName === user.fullName ? null : fullName,
      changes: {
        programme: orNull(values.programme),
        batch: orNull(values.batch),
        biography: orNull(values.biography),
        portfolioUrl: orNull(values.portfolioUrl),
        availabilityStatus: values.availabilityStatus,
        ...(newUniversity && { universityId: newUniversity }),
        ...(newDate && { graduationDate: newDate }),
      },
    };
    // A verified student loses the right to send bids until the next check (FR-07.3).
    if (newUniversity || newDate) setAsked(pending);
    else await save(pending);
  }, explain);

  const shownFailure = confirmation.failure ?? failure;
  return (
    <form noValidate onSubmit={submit} className="grid grid-cols-1 gap-5 bg-white p-6">
      {profile.isHidden && <Notice tone="error" title={t('hidden')} />}
      {shownFailure && <Notice tone="error" title={shownFailure} />}
      <TextField
        label={t('fullName')}
        autoComplete="name"
        error={errorOf('fullName')}
        {...form.register('fullName')}
      />
      <SelectField
        label={t('availability')}
        error={errorOf('availabilityStatus')}
        {...form.register('availabilityStatus')}
      >
        {(['AVAILABLE', 'LIMITED', 'UNAVAILABLE'] as const).map((value) => (
          <option key={value} value={value}>
            {t(`availabilities.${value}`)}
          </option>
        ))}
      </SelectField>
      {mayChangeStudies ? (
        <>
          <SelectField
            label={t('university')}
            hint={t('checkedAgain')}
            {...form.register('universityId')}
          >
            {!profile.universityId && <option value="">{t('missing')}</option>}
            {universities.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </SelectField>
          <TextField
            label={t('graduation')}
            hint={t('checkedAgain')}
            type="date"
            error={errorOf('graduationDate')}
            {...form.register('graduationDate')}
          />
        </>
      ) : (
        <p className="text-ink-soft">{t('fromVerification')}</p>
      )}
      <TextField
        label={t('programme')}
        hint={t('programmeHint')}
        error={errorOf('programme')}
        {...form.register('programme')}
      />
      <TextField label={t('batch')} error={errorOf('batch')} {...form.register('batch')} />
      <TextArea
        label={t('biography')}
        hint={t('biographyHint')}
        rows={6}
        error={errorOf('biography')}
        {...form.register('biography')}
      />
      <TextField
        label={t('portfolio')}
        hint={t('urlHint')}
        type="url"
        error={errorOf('portfolioUrl')}
        {...form.register('portfolioUrl')}
      />
      {isSaved && <Notice tone="success" title={t('saved')} />}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" isBusy={isSubmitting}>
          {t('save')}
        </Button>
        <ButtonLink href={`/students/${user.id}`} variant="secondary">
          {t('seePublic')}
        </ButtonLink>
      </div>
      {asked && (
        <ConfirmDialog
          title={t('confirmTitle')}
          message={t('confirm')}
          confirmLabel={t('confirmAction')}
          isBusy={confirmation.isBusy}
          onConfirm={async () => {
            await confirmation.run(() => save(asked), explain);
            setAsked(null);
          }}
          onClose={() => setAsked(null)}
        />
      )}
    </form>
  );
}

function Loader() {
  const { state, reload, retry } = useResource(loadStudentEditor);
  return (
    <Resource state={state} onRetry={retry}>
      {(data) => <Editor onSaved={reload} {...data} />}
    </Resource>
  );
}

export function StudentProfileForm() {
  return <RequireSession roles={['STUDENT']}>{() => <Loader />}</RequireSession>;
}
