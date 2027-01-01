'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

import { Button } from '@/components/ui/button';
import { TextField } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { login } from '@/lib/api/auth.api';
import { toFailure } from '@/lib/api/errors';
import { useSession } from '@/lib/session';

import { useAuthForm } from './use-auth-form';

/** Only addresses of this website are allowed, so a link cannot send people somewhere else. */
function safeTarget(next: string | null): string {
  return next && /^\/(?![/\\])/.test(next) ? next : '/dashboard';
}

export function LoginForm() {
  const t = useTranslations('auth');
  const router = useRouter();
  const target = safeTarget(useSearchParams().get('next'));
  const { status } = useSession();
  const [needsCode, setNeedsCode] = useState(false);
  const { form, failure, isSubmitting, errorOf, onSubmit } = useAuthForm('login', {
    email: '',
    password: '',
    twoFactorCode: '',
  });

  useEffect(() => {
    if (status === 'signed-in') router.replace(target);
  }, [status, router, target]);

  const submit = onSubmit(
    async ({ twoFactorCode, ...values }) => {
      try {
        await login({ ...values, ...(twoFactorCode && { twoFactorCode }) });
      } catch (error) {
        if (toFailure(error).kind !== 'two-factor-required') throw error;
        setNeedsCode(true);
      }
    },
    (error) => {
      if (toFailure(error).status !== 401) return null;
      return t(needsCode ? 'login.codeFailed' : 'login.failed');
    },
  );

  return (
    <form noValidate onSubmit={submit} className="grid gap-5">
      {failure && <Notice tone="error" title={failure} />}
      <TextField
        label={t('email')}
        type="email"
        autoComplete="username"
        error={errorOf('email')}
        {...form.register('email')}
      />
      <TextField
        label={t('password')}
        type="password"
        autoComplete="current-password"
        error={errorOf('password')}
        {...form.register('password')}
      />
      {needsCode && (
        <TextField
          label={t('login.code')}
          hint={t('login.codeHint')}
          autoComplete="one-time-code"
          autoFocus
          error={errorOf('twoFactorCode')}
          {...form.register('twoFactorCode')}
        />
      )}
      <Button type="submit" isBusy={isSubmitting}>
        {t('login.submit')}
      </Button>
      <Link href="/forgot-password" className="text-pen font-semibold underline">
        {t('login.forgot')}
      </Link>
      <p>
        {t('login.noAccount')}{' '}
        <Link href="/register" className="text-pen font-semibold underline">
          {t('login.register')}
        </Link>
      </p>
    </form>
  );
}
