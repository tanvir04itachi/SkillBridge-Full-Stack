import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { SkillReviews } from '@/features/skills/skill-reviews';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('skillReviews'))('title') };
}

export default async function SkillReviewsPage() {
  const t = await getTranslations('skillReviews');
  return (
    <div className="mx-auto grid max-w-4xl grid-cols-1 gap-6 px-4 py-10 sm:px-6">
      <h1 className="text-3xl sm:text-4xl">{t('title')}</h1>

      <SkillReviews />
    </div>
  );
}
