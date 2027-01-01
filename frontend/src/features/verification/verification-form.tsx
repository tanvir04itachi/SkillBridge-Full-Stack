'use client';

import { useTranslations } from 'next-intl';

import { Button } from '@/components/ui/button';
import { FileField, SelectField, TextField } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { toFailure } from '@/lib/api/errors';
import type { University, VerificationRequest } from '@/lib/api/types';
import { sendVerification } from '@/lib/api/verification.api';
import { useCheckedForm } from '@/lib/forms/use-checked-form';

const loadRules = async () => (await import('./schemas')).verificationSchema;

export function VerificationForm({
  previous,
  universities,
  onSent,
}: {
  /** Its details are filled in, so a student only corrects what was wrong. */
  previous: VerificationRequest | null;
  universities: University[];
  onSent: () => Promise<void>;
}) {
  const t = useTranslations('verification.form');
  const { form, failure, isSubmitting, errorOf, onSubmit } = useCheckedForm(loadRules, {
    universityId: previous?.universityId ?? '',
    studentIdNumber: previous?.studentIdNumber ?? '',
    graduationDate: previous?.graduationDate ?? '',
  });

  const submit = onSubmit(
    async ({ document, ...values }) => {
      const rejectedId = previous?.status === 'REJECTED' ? previous.id : null;
      await sendVerification({ ...values, document: document[0]! }, rejectedId);
      await onSent();
    },
    (error) => {
      const { status } = toFailure(error);
      if (status === 409) return t('conflict');
      return status === 413 || status === 415 ? t('fileRefused') : null;
    },
  );

  return (
    <form noValidate onSubmit={submit} className="grid gap-5 bg-white p-6">
      <Notice title={t('fakeTitle')}>
        <p>{t('fake')}</p>
        <a
          href="/sample-student-card.png"
          download
          className="text-pen inline-flex min-h-11 items-center font-semibold underline"
        >
          {t('sample')}
        </a>
      </Notice>
      {failure && <Notice tone="error" title={failure} />}
      <SelectField
        label={t('university')}
        error={errorOf('universityId')}
        {...form.register('universityId')}
      >
        <option value="">{t('choose')}</option>
        {universities.map(({ id, name }) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </SelectField>
      <TextField
        label={t('studentId')}
        hint={t('studentIdHint')}
        autoComplete="off"
        error={errorOf('studentIdNumber')}
        {...form.register('studentIdNumber')}
      />
      <TextField
        label={t('graduation')}
        hint={t('graduationHint')}
        type="date"
        error={errorOf('graduationDate')}
        {...form.register('graduationDate')}
      />
      <FileField
        label={t('document')}
        hint={t('documentHint')}
        accept="image/jpeg,image/png,application/pdf"
        error={errorOf('document')}
        {...form.register('document')}
      />
      <p className="text-ink-soft">{t('privacy')}</p>
      <Button type="submit" isBusy={isSubmitting}>
        {t(isSubmitting ? 'sending' : 'submit')}
      </Button>
    </form>
  );
}
