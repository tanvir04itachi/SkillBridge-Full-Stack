import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { SkillAdmin } from '@/features/skills/skill-admin';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('skills'))('adminTitle') };
}

export default async function SkillAdminPage() {
  const t = await getTranslations('skills');
  return (
    <div className="mx-auto grid max-w-4xl grid-cols-1 gap-6 px-4 py-10 sm:px-6">
      <h1 className="text-3xl sm:text-4xl">{t('adminTitle')}</h1>
      <p>{t('adminIntro')}</p>
      <SkillAdmin />
    </div>
  );
}
