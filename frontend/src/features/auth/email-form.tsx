'use client';

import { type ReactNode, useState } from 'react';
import { useTranslations } from 'next-intl';

import { Button } from '@/components/ui/button';
import { TextField } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { forgotPassword, resendConfirmation } from '@/lib/api/auth.api';
import { useCheckedForm } from '@/lib/forms/use-checked-form';

const loadRules = async () => (await import('./schemas')).emailSchema;

const ACTIONS = { forgot: forgotPassword, resend: resendConfirmation };

/** Asks for an e-mail address and sends a link. The answer never says whether an account exists. */
export function EmailForm({
  action,
  submitLabel,
  done,
}: {
  action: keyof typeof ACTIONS;
  submitLabel: string;
  done: { title: string; text?: ReactNode };
}) {
  const t = useTranslations('auth');
  const [isSent, setIsSent] = useState(false);
  const { form, failure, isSubmitting, errorOf, onSubmit } = useCheckedForm(loadRules, {
    email: '',
  });

  if (isSent) {
    return (
      <Notice tone="success" title={done.title}>
        {done.text}
      </Notice>
    );
  }
  return (
    <form
      noValidate
      onSubmit={onSubmit(async ({ email }) => {
        await ACTIONS[action](email);
        setIsSent(true);
      })}
      className="grid gap-5"
    >
      {failure && <Notice tone="error" title={failure} />}
      <TextField
        label={t('email')}
        type="email"
        autoComplete="email"
        error={errorOf('email')}
        {...form.register('email')}
      />
      <Button type="submit" isBusy={isSubmitting}>
        {submitLabel}
      </Button>
    </form>
  );
}
