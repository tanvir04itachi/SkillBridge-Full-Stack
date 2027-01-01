import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { ClientProfileForm } from '@/features/profiles/client-profile-form';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('profile'))('clientTitle') };
}

export default async function ClientProfilePage() {
  const t = await getTranslations('profile');
  return (
    <div className="mx-auto grid max-w-4xl grid-cols-1 gap-6 px-4 py-10 sm:px-6">
      <h1 className="text-3xl sm:text-4xl">{t('clientTitle')}</h1>
      <p>{t('clientIntro')}</p>
      <ClientProfileForm />
    </div>
  );
}
