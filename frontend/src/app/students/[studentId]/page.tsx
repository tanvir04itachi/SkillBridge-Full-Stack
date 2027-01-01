import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { PublicStudent } from '@/features/profiles/public-student';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('publicProfile'))('studentTitle') };
}

export default async function PublicStudentPage({
  params,
}: {
  params: Promise<{ studentId: string }>;
}) {
  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <PublicStudent id={(await params).studentId} />
    </div>
  );
}
