'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { type ReactNode, useState } from 'react';
import { useWatch } from 'react-hook-form';

import { Button, ButtonLink } from '@/components/ui/button';
import { Checkbox, RadioCards, TextField } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { register as createAccount } from '@/lib/api/auth.api';
import { toFailure } from '@/lib/api/errors';
import { useCheckedForm } from '@/lib/forms/use-checked-form';

const loadRules = async () => (await import('./schemas')).registerSchema;

/** Opens in a new tab, so nothing typed into the form is lost. */
const legalLink = (href: string) =>
  function LegalLink(chunks: ReactNode) {
    return (
      <Link href={href} target="_blank" className="text-pen font-semibold underline">
        {chunks}
      </Link>
    );
  };

export function RegisterForm() {
  const t = useTranslations('auth');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const { form, failure, isSubmitting, errorOf, onSubmit } = useCheckedForm(loadRules, {
    role: 'STUDENT',
    fullName: '',
    organizationName: '',
    email: '',
    password: '',
    acceptedPolicies: false,
  });
  const role = useWatch({ control: form.control, name: 'role' });

  const submit = onSubmit(
    async ({ organizationName, ...values }) => {
      await createAccount({ ...values, ...(values.role === 'CLIENT' && { organizationName }) });
      setSentTo(values.email);
    },
    (error) => {
      const { status, fields } = toFailure(error);
      if (status === 409) return t('register.failed');
      return fields.includes('password') ? t('register.passwordRefused') : null;
    },
  );

  if (sentTo) {
    return (
      <>
        <Notice tone="success" title={t('register.doneTitle')}>
          <p>{t('register.done', { email: sentTo })}</p>
          <p className="text-ink-soft mt-2">{t('register.demoInbox')}</p>
          <Link href="/dev/mail-inbox" className="text-pen font-semibold underline">
            {t('register.openInbox')}
          </Link>
        </Notice>
        <ButtonLink href="/login">{t('backToLogin')}</ButtonLink>
      </>
    );
  }

  return (
    <form noValidate onSubmit={submit} className="grid gap-5">
      {failure && <Notice tone="error" title={failure} />}
      <RadioCards
        legend={t('register.role')}
        options={[
          {
            value: 'STUDENT',
            label: t('register.student'),
            hint: t('register.studentHint'),
          },
          { value: 'CLIENT', label: t('register.client'), hint: t('register.clientHint') },
        ]}
        {...form.register('role')}
      />
      <TextField
        label={t('register.fullName')}
        autoComplete="name"
        error={errorOf('fullName')}
        {...form.register('fullName')}
      />
      {role === 'CLIENT' && (
        <TextField
          label={t('register.organizationName')}
          autoComplete="organization"
          error={errorOf('organizationName')}
          {...form.register('organizationName')}
        />
      )}
      <TextField
        label={t('email')}
        hint={role === 'STUDENT' ? t('register.emailHint') : undefined}
        type="email"
        autoComplete="email"
        error={errorOf('email')}
        {...form.register('email')}
      />
      <TextField
        label={t('password')}
        hint={t('passwordHint')}
        type="password"
        autoComplete="new-password"
        error={errorOf('password')}
        {...form.register('password')}
      />
      <Checkbox error={errorOf('acceptedPolicies')} {...form.register('acceptedPolicies')}>
        {t.rich('register.accept', { terms: legalLink('/terms'), privacy: legalLink('/privacy') })}
      </Checkbox>
      <Button type="submit" isBusy={isSubmitting}>
        {t('register.submit')}
      </Button>
      <p>
        {t('register.haveAccount')}{' '}
        <Link href="/login" className="text-pen font-semibold underline">
          {t('register.logIn')}
        </Link>
      </p>
    </form>
  );
}
