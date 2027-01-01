'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { type ReactNode, useEffect } from 'react';

import { ButtonLink } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { ErrorState, LoadingState } from '@/components/ui/states';
import { useFailureText } from '@/lib/api/errors';
import type { Role, User } from '@/lib/api/types';
import { restoreSession } from '@/lib/restore-session';
import { useSession, waitForSession } from '@/lib/session';

/** Sends visitors to the login page. This only helps people; the backend checks every request. */
export function RequireSession({
  roles,
  children,
}: {
  /** Leave it out to let every account in. */
  roles?: Role[];
  children: (user: User) => ReactNode;
}) {
  const t = useTranslations();
  const toText = useFailureText();
  const session = useSession();
  const router = useRouter();
  const path = usePathname();
  const isGuest = session.status === 'guest';

  useEffect(() => {
    if (isGuest) router.replace(`/login?next=${encodeURIComponent(path)}`);
  }, [isGuest, router, path]);

  if (session.status === 'failed') {
    return (
      <ErrorState
        message={toText(session.error)}
        onRetry={() => {
          waitForSession();
          void restoreSession();
        }}
      />
    );
  }
  if (session.status !== 'signed-in') return <LoadingState />;
  if (roles && !roles.includes(session.user.role)) {
    return (
      <Notice tone="error" title={t('errors.notAllowed')}>
        <ButtonLink href="/dashboard" variant="secondary" className="mt-2">
          {t('nav.dashboard')}
        </ButtonLink>
      </Notice>
    );
  }
  return children(session.user);
}
