import type { Metadata } from 'next';
import { useTranslations } from 'next-intl';
import { getTranslations } from 'next-intl/server';

import { LegalDocument } from '@/components/layout/legal-document';

const SECTIONS = ['demo', 'money', 'integrity', 'ownership', 'conduct', 'disputes'] as const;

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('terms'))('title') };
}

export default function TermsPage() {
  const t = useTranslations('terms');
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
