import type { Metadata } from 'next';
import { useTranslations } from 'next-intl';
import { getTranslations } from 'next-intl/server';

import { LegalDocument } from '@/components/layout/legal-document';

const SECTIONS = ['collect', 'why', 'who', 'long', 'erase'] as const;

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('privacy'))('title') };
}

export default function PrivacyPage() {
  const t = useTranslations('privacy');
  return (
    <LegalDocument
      title={t('title')}
      version={t('version')}
      sections={SECTIONS.map((key) => ({
        title: t(`items.${key}.title`),
        text: t(`items.${key}.text`),
      }))}
    />
  );
}
