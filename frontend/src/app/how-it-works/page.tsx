import type { Metadata } from 'next';
import { useTranslations } from 'next-intl';
import { getTranslations } from 'next-intl/server';

const STEPS = ['verify', 'post', 'bid', 'fund', 'work', 'release', 'review'] as const;
const PROBLEMS = ['overdue', 'cancel', 'dispute'] as const;
/** The same weights as in the matching service of the backend (SUS-04). */
const WEIGHTS = { skills: 40, rating: 20, budget: 15, availability: 15, recency: 10 } as const;
const FACTORS = Object.keys(WEIGHTS) as (keyof typeof WEIGHTS)[];

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('how'))('title') };
}

export default function HowItWorksPage() {
  const t = useTranslations('how');
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <h1>{t('title')}</h1>
      <p className="mt-4 text-xl">{t('intro')}</p>
      <ol className="mt-10 bg-white">
        {STEPS.map((step, index) => (
          <li
            key={step}
            className="border-line flex gap-5 border-dashed px-5 py-5 not-first:border-t-2 sm:px-8"
          >
            <span aria-hidden className="text-pen w-6 shrink-0 text-3xl leading-none font-bold">
              {index + 1}
            </span>
            <div>
              <h2 className="text-xl sm:text-xl">{t(`steps.${step}.title`)}</h2>
              <p className="mt-1">{t(`steps.${step}.text`)}</p>
            </div>
          </li>
        ))}
      </ol>

      <h2 className="mt-14">{t('lateTitle')}</h2>
      <ul className="marker:text-pen mt-4 list-disc space-y-3 pl-5">
        {PROBLEMS.map((item) => (
          <li key={item}>{t(`late.${item}`)}</li>
        ))}
      </ul>

      <h2 className="mt-14">{t('matchTitle')}</h2>
      <p className="mt-3">{t('matchIntro')}</p>
      <table className="mt-4 w-full bg-white text-left">
        <thead>
          <tr>
            <th scope="col" className="px-4 py-3">
              {t('matchFactor')}
            </th>
            <th scope="col" className="px-4 py-3 text-right">
              {t('matchWeight')}
            </th>
          </tr>
        </thead>
        <tbody>
          {FACTORS.map((factor) => (
            <tr key={factor} className="border-wall-deep border-t">
              <td className="px-4 py-2">{t(`match.${factor}`)}</td>
              <td className="px-4 py-2 text-right">{`${WEIGHTS[factor]}%`}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
