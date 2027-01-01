'use client';

import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { Button, ButtonLink } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { confirmEmail } from '@/lib/api/auth.api';
import { isBadLink, toFailure, useFailureText } from '@/lib/api/errors';

import { EmailForm } from './email-form';

/** Waits for a click, because mail programs may open links in advance and a link works once. */
export function ConfirmEmail() {
  const t = useTranslations('auth');
  const toText = useFailureText();
  const token = useSearchParams().get('token');
  const [state, setState] = useState<'ready' | 'busy' | 'done'>('ready');
  const [failure, setFailure] = useState<string | null>(null);

  const confirm = async () => {
    setState('busy');
    setFailure(null);
    try {
      await confirmEmail(token ?? '');
      setState('done');
    } catch (error) {
      setFailure(isBadLink(toFailure(error).status) ? t('confirm.failed') : toText(error));
      setState('ready');
    }
  };

  if (state === 'done') {
    return (
      <>
        <Notice tone="success" title={t('confirm.doneTitle')}>
          {t('confirm.done')}
        </Notice>
        <ButtonLink href="/login">{t('backToLogin')}</ButtonLink>
      </>
    );
  }
  return (
    <>
      {failure && <Notice tone="error" title={failure} />}
      {token && !failure && <p>{t('confirm.intro')}</p>}
      {token && (
        <Button isBusy={state === 'busy'} onClick={confirm}>
          {t('confirm.submit')}
        </Button>
      )}
      {(!token || failure) && (
        <section className="grid gap-4">
          <h2 className="text-xl sm:text-xl">{t('confirm.resendTitle')}</h2>
          <EmailForm
            action="resend"
            submitLabel={t('confirm.resend')}
            done={{ title: t('confirm.resent') }}
          />
        </section>
      )}
    </>
  );
}
