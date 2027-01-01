'use client';

import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useTransition } from 'react';

import { LOCALE_COOKIE, LOCALES, type Locale } from '@/i18n/locale';

const NAMES: Record<Locale, string> = { en: 'English', bn: 'বাংলা' };
const ONE_YEAR = 365 * 24 * 60 * 60;

function remember(locale: Locale): void {
  document.cookie = `${LOCALE_COOKIE}=${locale}; path=/; max-age=${ONE_YEAR}; samesite=lax`;
}

/** Changes the language without a page reload, so text typed into a form stays. */
export function LanguageSwitch() {
  const t = useTranslations('nav');
  const current = useLocale();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const choose = (locale: Locale) => {
    remember(locale);
    startTransition(() => router.refresh());
  };

  return (
    <div role="group" aria-label={t('language')} aria-busy={isPending} className="flex gap-1">
      {LOCALES.map((locale) => (
        <button
          key={locale}
          type="button"
          lang={locale}
          aria-pressed={locale === current}
          onClick={() => choose(locale)}
          className="text-pen aria-pressed:text-ink min-h-11 px-2 underline aria-pressed:font-semibold aria-pressed:no-underline"
        >
          {NAMES[locale]}
        </button>
      ))}
    </div>
  );
}
