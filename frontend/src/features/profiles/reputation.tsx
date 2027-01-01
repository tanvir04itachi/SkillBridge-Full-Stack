'use client';

import { useFormatter, useTranslations } from 'next-intl';

import type { Review } from '@/lib/api/types';

/** What is known about a person, always written in words (UI-04). */
export function TrustLabel({
  isStrong = false,
  children,
}: {
  isStrong?: boolean;
  children: string;
}) {
  return (
    <p
      className={`w-fit px-3 py-1 font-semibold ${isStrong ? 'bg-leaf text-white' : 'border-line border-2 bg-white'}`}
    >
      {children}
    </p>
  );
}

export function useRatingText() {
  const t = useTranslations('reputation');
  const format = useFormatter();
  return (average: string | number, count: number): string =>
    count === 0
      ? t('noRating')
      : t('rating', {
          average: format.number(Number(average), { maximumFractionDigits: 1 }),
          count,
        });
}

/** A link that somebody typed. Search engines and the other website learn nothing from it. */
export function OutsideLink({ href }: { href: string }) {
  if (!/^https?:\/\//i.test(href)) return null;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer nofollow"
      className="text-pen w-fit font-semibold break-all underline"
    >
      {href}
    </a>
  );
}

export function ReviewList({ reviews }: { reviews: Review[] }) {
  const t = useTranslations('reputation');
  const format = useFormatter();
  return (
    <section className="bg-white p-6">
      <h2>{t('reviews')}</h2>
      {reviews.length === 0 && <p className="text-ink-soft mt-2">{t('noReviews')}</p>}
      <ul>
        {reviews.map((review) => (
          <li key={review.id} className="border-wall-deep py-4 not-first:border-t-2">
            <p className="font-semibold">
              {t('stars', { rating: review.rating, name: review.reviewerName })}
            </p>
            <p className="text-ink-soft">
              {format.dateTime(new Date(review.publishedAt), { dateStyle: 'long' })}
            </p>
            {review.comment && <p className="mt-1 break-words">{review.comment}</p>}
            {review.response && (
              <p className="border-wall-deep mt-2 border-l-4 pl-3 break-words">
                {t('response', { text: review.response })}
              </p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
