'use client';

import { usePathname, useRouter } from 'next/navigation';
import { type ReactNode, useEffect } from 'react';

import { LoadingState } from '@/components/ui/states';
import type { User } from '@/lib/api/types';
import { useSession } from '@/lib/session';

/** Sends visitors to the login page. This only helps people; the backend checks every request. */
export function RequireSession({ children }: { children: (user: User) => ReactNode }) {
  const session = useSession();
  const router = useRouter();
  const path = usePathname();
  const isGuest = session.status === 'guest';

  useEffect(() => {
    if (isGuest) router.replace(`/login?next=${encodeURIComponent(path)}`);
  }, [isGuest, router, path]);

  return session.status === 'signed-in' ? children(session.user) : <LoadingState />;
}
