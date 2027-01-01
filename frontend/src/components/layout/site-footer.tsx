import Link from 'next/link';
import { useTranslations } from 'next-intl';

export function SiteFooter() {
  const t = useTranslations('footer');
  return (
    <footer className="bg-ink mt-20 text-white">
      <div className="mx-auto flex max-w-6xl flex-wrap justify-between gap-x-10 gap-y-3 px-4 py-8 sm:px-6">
        <p className="max-w-xl">{t('demo')}</p>
        <nav aria-label={t('label')} className="flex flex-wrap gap-x-6">
          <Link href="/dev/demo-accounts" className="underline focus-visible:outline-white">
            {t('demoAccounts')}
          </Link>
          <Link href="/terms" className="underline focus-visible:outline-white">
            {t('terms')}
          </Link>
          <Link href="/privacy" className="underline focus-visible:outline-white">
            {t('privacy')}
          </Link>
        </nav>
      </div>
    </footer>
  );
}
