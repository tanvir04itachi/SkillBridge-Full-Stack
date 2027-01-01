'use client';

import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { Button, ButtonLink } from '@/components/ui/button';
import { TextField } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { resetPassword } from '@/lib/api/auth.api';
import { isBadLink, toFailure } from '@/lib/api/errors';
import { endSession } from '@/lib/session';
import { useCheckedForm } from '@/lib/forms/use-checked-form';

const loadRules = async () => (await import('./schemas')).resetSchema;

export function ResetPasswordForm() {
  const t = useTranslations('auth');
  const token = useSearchParams().get('token');
  const [isDone, setIsDone] = useState(false);
  const { form, failure, isSubmitting, errorOf, onSubmit } = useCheckedForm(loadRules, {
    password: '',
  });

  if (isDone) {
    return (
      <>
        <Notice tone="success" title={t('reset.doneTitle')}>
          {t('reset.done')}
        </Notice>
        <ButtonLink href="/login">{t('backToLogin')}</ButtonLink>
      </>
    );
  }
  const askAgain = (
    <ButtonLink href="/forgot-password" variant="secondary">
      {t('reset.again')}
    </ButtonLink>
  );
  if (!token) {
    return (
      <>
        <Notice tone="error" title={t('reset.missing')} />
        {askAgain}
      </>
    );
  }

  const submit = onSubmit(
    async ({ password }) => {
      await resetPassword(token, password);
      endSession();
      setIsDone(true);
    },
    (error) => {
      const { status, fields } = toFailure(error);
      if (fields.includes('password')) return t('register.passwordRefused');
      return isBadLink(status) ? t('reset.failed') : null;
    },
  );
  return (
    <form noValidate onSubmit={submit} className="grid gap-5">
      {failure && <Notice tone="error" title={failure} />}
      <TextField
        label={t('newPassword')}
        hint={t('passwordHint')}
        type="password"
        autoComplete="new-password"
        error={errorOf('password')}
        {...form.register('password')}
      />
      <Button type="submit" isBusy={isSubmitting}>
        {t('reset.submit')}
      </Button>
      {failure && askAgain}
    </form>
  );
}
