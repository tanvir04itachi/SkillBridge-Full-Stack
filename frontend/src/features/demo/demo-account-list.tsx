'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { logout } from '@/lib/api/auth.api';
import { useFailureText } from '@/lib/api/errors';
import { useSession } from '@/lib/session';

import { DEMO_ACCOUNTS } from './demo-accounts';

export function DemoAccountList() {
  const t = useTranslations();
  const router = useRouter();
  const toText = useFailureText();
  const { status } = useSession();
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  const use = async (key: string) => {
    setBusyKey(key);
    setFailure(null);
    try {
      if (status === 'signed-in') await logout();
      router.push(`/login?demo=${key}`);
    } catch (error) {
      setFailure(toText(error));
      setBusyKey(null);
    }
  };

  return (
    <div className="grid gap-4">
      {failure && <Notice tone="error" title={failure} />}
      <ul className="bg-white px-5 sm:px-8">
        {DEMO_ACCOUNTS.map(({ key, email, role }) => (
          <li
            key={key}
            className="border-line flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-dashed py-5 not-first:border-t-2"
          >
            <div className="min-w-0">
              <h2 className="text-xl sm:text-xl">{t(`demo.accounts.${key}.title`)}</h2>
              <p>{t(`demo.accounts.${key}.text`)}</p>
              <p className="text-ink-soft break-words">
                {t('demo.identity', { role: t(`account.roles.${role}`), email })}
              </p>
            </div>
            <Button
              variant="secondary"
              isBusy={busyKey === key}
              aria-label={t('demo.useLabel', { email })}
              onClick={() => use(key)}
            >
              {t('demo.use')}
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}
