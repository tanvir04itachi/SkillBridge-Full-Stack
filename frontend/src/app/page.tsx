import { useTranslations } from 'next-intl';

import { ButtonLink } from '@/components/ui/button';
import { JobFlyer } from '@/features/landing/job-flyer';
import { formatMoney } from '@/lib/money';

const MONEY = {
  amount: formatMoney(100_000),
  student: formatMoney(90_000),
  fee: formatMoney(10_000),
};
const STEPS = ['pay', 'hold', 'release'] as const;
const STUDENTS = ['verify', 'fee', 'limit'] as const;
const CLIENTS = ['verified', 'revision', 'dispute'] as const;

export default function HomePage() {
  const t = useTranslations('home');
  const common = useTranslations('common');
  return (
    <>
      <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 py-10 sm:px-6 lg:grid-cols-[6fr_5fr] lg:py-16">
        <div>
          <h1 className="lg:text-6xl">{t('title')}</h1>
          <p className="mt-5 max-w-xl text-xl">{t('intro')}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <ButtonLink href="/register">{t('start')}</ButtonLink>
            <ButtonLink href="/how-it-works" variant="secondary">
              {t('learn')}
            </ButtonLink>
          </div>
        </div>
        <JobFlyer />
      </div>

      <section className="bg-white py-14">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <h2 className="max-w-2xl">{t('moneyTitle', MONEY)}</h2>
          <ol className="mt-8 grid gap-8 md:grid-cols-3">
            {STEPS.map((step, index) => (
              <li key={step} className="border-pen border-t-4 pt-4">
                <span aria-hidden className="text-pen text-3xl font-bold">
                  {index + 1}
                </span>
                <p className="mt-1">{t(`money.${step}`, MONEY)}</p>
              </li>
            ))}
          </ol>
          <p className="text-ink-soft mt-8">{common('demoMoney')}</p>
        </div>
      </section>

      <div className="mx-auto grid max-w-6xl gap-x-16 gap-y-12 px-4 py-14 sm:px-6 md:grid-cols-2">
        <section>
          <h2>{t('studentsTitle')}</h2>
          <ul className="marker:text-pen mt-4 list-disc space-y-3 pl-5">
            {STUDENTS.map((item) => (
              <li key={item}>{t(`students.${item}`)}</li>
            ))}
          </ul>
        </section>
        <section>
          <h2>{t('clientsTitle')}</h2>
          <ul className="marker:text-pen mt-4 list-disc space-y-3 pl-5">
            {CLIENTS.map((item) => (
              <li key={item}>{t(`clients.${item}`)}</li>
            ))}
          </ul>
        </section>
      </div>

      <section className="bg-marigold -mb-20">
        <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
          <h2 className="max-w-3xl">{t('integrityTitle')}</h2>
          <p className="mt-2 max-w-2xl">{t('integrity')}</p>
        </div>
      </section>
    </>
  );
}
