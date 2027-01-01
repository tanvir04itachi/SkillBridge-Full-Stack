'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';

import { useSession } from '@/lib/session';

import { LanguageSwitch } from './language-switch';

const LINK = 'inline-flex min-h-11 items-center font-semibold hover:underline';

export function SiteHeader() {
  const t = useTranslations();
  const { status } = useSession();
  return (
    <header className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-x-6 px-4 py-3 sm:px-6">
      <Link
        href="/"
        className="text-pen mr-auto inline-flex min-h-11 items-center text-2xl font-extrabold"
      >
        {t('common.appName')}
      </Link>
      <LanguageSwitch />
      <nav aria-label={t('nav.label')} className="flex w-full flex-wrap gap-x-6 sm:w-auto">
        <Link href="/jobs" className={LINK}>
          {t('nav.jobs')}
        </Link>
        <Link href="/how-it-works" className={LINK}>
          {t('nav.howItWorks')}
        </Link>
        {(status === 'guest' || status === 'failed') && (
          <>
            <Link href="/login" className={LINK}>
              {t('nav.logIn')}
            </Link>
            <Link href="/register" className={LINK}>
              {t('nav.register')}
            </Link>
          </>
        )}
        {status === 'signed-in' && (
          <Link href="/dashboard" className={LINK}>
            {t('nav.dashboard')}
          </Link>
        )}
      </nav>
    </header>
  );
}
