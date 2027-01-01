'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { formatMoney } from '@/lib/money';

/** Invented people. The names are the same in both languages, as on a real flyer. */
const BIDS = [
  { name: 'Ayesha', poisha: 150_000 },
  { name: 'Nafis', poisha: 180_000 },
  { name: 'Tasnim', poisha: 165_000 },
];

/** A wall flyer like the ones around campus. Its tear-off strips are the bids. */
export function JobFlyer() {
  const t = useTranslations('home.flyer');
  const [chosen, setChosen] = useState<number | null>(null);
  const bid = chosen === null ? undefined : BIDS[chosen];

  return (
    <section aria-label={t('label')} className="mx-auto w-full max-w-md">
      <div className="relative rotate-[1.2deg]">
        <span
          aria-hidden
          className="bg-marigold/90 absolute -top-3 left-1/2 z-1 h-7 w-28 -translate-x-1/2 -rotate-3"
        />
        <div className="bg-white px-6 pt-10 pb-6">
          <h2 className="text-pen text-3xl leading-[1.1] font-extrabold sm:text-4xl">
            {t('title')}
          </h2>
          <p className="mt-3">{t('body')}</p>
          <p className="mt-3 font-semibold">
            {t('budget', { min: formatMoney(100_000), max: formatMoney(200_000) })}
          </p>
        </div>
        <div role="group" aria-label={t('example')} className="flex">
          {BIDS.map(({ name, poisha }, index) => (
            <button
              key={name}
              type="button"
              aria-pressed={chosen === index}
              onClick={() => setChosen(index)}
              className="border-line hover:bg-marigold aria-pressed:bg-marigold flex h-44 flex-1 items-center justify-center border-t-2 border-dashed bg-white font-semibold transition-[translate,rotate,background-color] duration-300 not-first:border-l-2 [writing-mode:vertical-rl] aria-pressed:translate-y-5 aria-pressed:-rotate-4"
            >
              {t('strip', { name, amount: formatMoney(poisha) })}
            </button>
          ))}
        </div>
      </div>
      <div role="status" className="mt-9 min-h-20">
        <p>
          {bid ? t('chosen', { name: bid.name, amount: formatMoney(bid.poisha) }) : t('waiting')}
        </p>
        {bid && (
          <button
            type="button"
            onClick={() => setChosen(null)}
            className="text-pen min-h-11 font-semibold underline"
          >
            {t('undo')}
          </button>
        )}
      </div>
    </section>
  );
}
