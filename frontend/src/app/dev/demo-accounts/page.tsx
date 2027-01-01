import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { DemoAccountList } from '@/features/demo/demo-account-list';
import { DEMO_PASSWORD } from '@/features/demo/demo-accounts';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('demo'))('title') };
}

export default async function DemoAccountsPage() {
  const t = await getTranslations('demo');
  return (
    <div className="mx-auto grid max-w-4xl grid-cols-1 gap-6 px-4 py-10 sm:px-6">
      <h1 className="text-3xl sm:text-4xl">{t('title')}</h1>
      <p>{t('intro', { password: DEMO_PASSWORD })}</p>
      <p>{t('staff')}</p>
      <DemoAccountList />
    </div>
  );
}
