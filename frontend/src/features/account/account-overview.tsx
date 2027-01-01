'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { Button, ButtonLink } from '@/components/ui/button';
import { Facts } from '@/components/ui/facts';
import { Notice } from '@/components/ui/notice';
import { RequireSession } from '@/features/auth/require-session';
import { logout } from '@/lib/api/auth.api';
import { useFailureText } from '@/lib/api/errors';
import type { User } from '@/lib/api/types';

import { DeviceSessions } from './device-sessions';

const DOCS_URL = `${process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000'}/docs`;

const QUEUE = { key: 'queue', href: '/admin/verification' } as const;
const SKILL_REVIEWS = { key: 'skillReviews', href: '/admin/skill-reviews' } as const;
const PAGES = {
  STUDENT: [
    { key: 'findJobs', href: '/jobs' },
    { key: 'profile', href: '/student/profile' },
    { key: 'skills', href: '/student/skills' },
    { key: 'verification', href: '/student/verification' },
  ],
  CLIENT: [
    { key: 'postJob', href: '/client/jobs/new' },
    { key: 'ownJobs', href: '/client/jobs' },
    { key: 'clientProfile', href: '/client/profile' },
  ],
  MODERATOR: [QUEUE, SKILL_REVIEWS],
  ADMIN: [
    QUEUE,
    SKILL_REVIEWS,
    { key: 'skillAdmin', href: '/admin/skills' },
    { key: 'inbox', href: '/dev/mail-inbox' },
  ],
} as const;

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
  const canVerify = user.status === 'PENDING_VERIFICATION' || user.status === 'REJECTED';
  const facts: [string, string][] = [
    [t('role'), t(`roles.${user.role}`)],
    [t('status'), status],
    [auth('email'), user.email],
    ...(user.organizationName
      ? [[t('organization'), user.organizationName] as [string, string]]
      : []),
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
      {canVerify && (
        <Notice title={t('verifyTitle')}>
          <p>{t('verifyHint')}</p>
          <ButtonLink href="/student/verification" className="mt-3">
            {t('verifyAction')}
          </ButtonLink>
        </Notice>
      )}
      <nav aria-label={t('linksLabel')} className="flex flex-wrap gap-3">
        {PAGES[user.role].map(({ key, href }) => (
          <ButtonLink key={key} href={href} variant="secondary">
            {t(`links.${key}`)}
          </ButtonLink>
        ))}
      </nav>
      <Facts facts={facts} />
      <Notice title={t('comingTitle')}>{t('coming', { docs: DOCS_URL })}</Notice>
      <DeviceSessions />
    </div>
  );
}

export function AccountOverview() {
  return <RequireSession>{(user) => <Overview user={user} />}</RequireSession>;
}
