'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { type ReactNode, useEffect, useRef } from 'react';

import { type Step, STEPS } from './steps';

export const addressOf = (id: string, step: Step) => `/client/jobs/${id}/edit?step=${step}`;

/** The heading gets the focus after each step, so that screen readers announce the new screen. */
export function Screen({
  step,
  jobId,
  children,
}: {
  step: Step;
  jobId?: string;
  children: ReactNode;
}) {
  const t = useTranslations('jobForm');
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (jobId) heading.current?.focus();
  }, [jobId]);
  return (
    <div className="grid grid-cols-1 gap-6 bg-white p-6">
      <nav aria-label={t('stepsLabel')}>
        <ol className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
          {STEPS.map((item, index) => {
            const text = t('stepName', { number: index + 1, name: t(`steps.${item}`) });
            const isCurrent = item === step;
            return (
              <li
                key={item}
                aria-current={isCurrent ? 'step' : undefined}
                className={`border-t-4 pt-1 ${isCurrent ? 'border-pen font-semibold' : 'border-wall-deep'}`}
              >
                {jobId && !isCurrent ? (
                  <Link href={addressOf(jobId, item)} className="text-pen block underline">
                    {text}
                  </Link>
                ) : (
                  text
                )}
              </li>
            );
          })}
        </ol>
      </nav>
      <h2 ref={heading} tabIndex={-1}>
        {t(`headings.${step}`)}
      </h2>
      {children}
    </div>
  );
}
