'use client';

import { useRouter } from 'next/navigation';

import { RequireSession } from '@/features/auth/require-session';

import { DescribeStep } from './describe-step';
import { addressOf, Screen } from './step-screen';

/** The first screen creates the draft. "Back" must not create a second one, so it is replaced. */
export function NewJob() {
  const router = useRouter();
  return (
    <RequireSession roles={['CLIENT']}>
      {() => (
        <Screen step="describe">
          <DescribeStep onSaved={(job) => router.replace(addressOf(job.id, 'skills'))} />
        </Screen>
      )}
    </RequireSession>
  );
}
