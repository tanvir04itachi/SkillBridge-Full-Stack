'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { RequireSession } from '@/features/auth/require-session';
import { logout } from '@/lib/api/auth.api';
import { useFailureText } from '@/lib/api/errors';
import type { User } from '@/lib/api/types';

import { DeviceSessions } from './device-sessions';

const DOCS_URL = `${process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000'}/docs`;

function Overview({ user }: { user: User }) {
  const t = useTranslations('account');
  const auth = useTranslations('auth');
  const toText = useFailureText();
  const router = useRouter();
  const [isLeaving, setIsLeaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const leave = async () => {
    setIsLeaving(true);
    setFailure(null);
    try {
      await logout();
      router.replace('/');
    } catch (error) {
      setFailure(toText(error));
      setIsLeaving(false);
    }
  };

  // Clients are never called "verified", because only their e-mail was checked (FR-08.2).
  const status =
    user.role === 'CLIENT' && user.status === 'ACTIVE'
      ? t('emailConfirmed')
      : t(`statuses.${user.status}`);
  const facts = [
    [t('role'), t(`roles.${user.role}`)],
    [t('status'), status],
    [auth('email'), user.email],
    ...(user.organizationName ? [[t('organization'), user.organizationName]] : []),
  ];

  return (
    <div className="grid gap-10">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <h1 className="text-3xl break-words sm:text-4xl">{t('title', { name: user.fullName })}</h1>
        <Button variant="secondary" isBusy={isLeaving} onClick={leave}>
          {t('logOut')}
        </Button>
      </div>
      {failure && <Notice tone="error" title={failure} />}
      <dl className="grid gap-x-8 gap-y-4 bg-white p-6 sm:grid-cols-2">
        {facts.map(([label, value]) => (
          <div key={label}>
            <dt className="text-ink-soft">{label}</dt>
            <dd className="font-semibold break-words">{value}</dd>
          </div>
        ))}
      </dl>
      <Notice title={t('comingTitle')}>{t('coming', { docs: DOCS_URL })}</Notice>
      <DeviceSessions />
    </div>
  );
}

export function AccountOverview() {
  return <RequireSession>{(user) => <Overview user={user} />}</RequireSession>;
}
