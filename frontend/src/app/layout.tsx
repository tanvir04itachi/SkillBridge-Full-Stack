import type { Metadata } from 'next';
import { NextIntlClientProvider } from 'next-intl';
import { getLocale, getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';

import { SessionLoader } from '@/components/layout/session-loader';
import { SiteFooter } from '@/components/layout/site-footer';
import { SiteHeader } from '@/components/layout/site-header';

import './globals.css';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('common');
  return {
    title: { default: t('appName'), template: `%s | ${t('appName')}` },
    description: t('tagline'),
  };
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  const t = await getTranslations('common');
  return (
    <html lang={await getLocale()}>
      <body className="flex flex-col">
        <NextIntlClientProvider>
          <a
            href="#content"
            className="bg-pen absolute -top-20 left-4 z-10 px-4 py-2 font-semibold text-white focus:top-4"
          >
            {t('skipToContent')}
          </a>
          <SessionLoader />
          <SiteHeader />
          <main id="content" tabIndex={-1} className="flex-1 outline-none">
            {children}
          </main>
          <SiteFooter />
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
