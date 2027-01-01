import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { AccountOverview } from '@/features/account/account-overview';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('nav'))('dashboard') };
}

export default function DashboardPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <AccountOverview />
    </div>
  );
}
