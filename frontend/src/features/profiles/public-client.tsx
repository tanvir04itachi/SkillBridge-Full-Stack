'use client';

import { useFormatter, useTranslations } from 'next-intl';
import { useCallback } from 'react';

import { Facts } from '@/components/ui/facts';
import { Resource } from '@/components/ui/resource';
import { RequireSession } from '@/features/auth/require-session';
import { loadClient } from '@/lib/api/profile.api';
import type { PublicClient as Client } from '@/lib/api/types';
import { useResource } from '@/lib/use-resource';

import { OutsideLink, ReviewList, TrustLabel, useRatingText } from './reputation';

function Profile({ client }: { client: Client }) {
  const t = useTranslations('publicProfile');
  const account = useTranslations('account');
  const format = useFormatter();
  const ratingText = useRatingText();
  return (
    <div className="grid grid-cols-1 gap-8">
      <header className="grid gap-3">
        <h1 className="text-3xl break-words sm:text-4xl">{client.organizationName}</h1>
        {/* Never "verified", because only the e-mail was checked (FR-08.2). */}
        <TrustLabel>{account('emailConfirmed')}</TrustLabel>
        {client.organizationType && <p className="text-xl">{client.organizationType}</p>}
      </header>
      <Facts
        facts={[
          [t('rating'), ratingText(client.ratingAverage, client.ratingCount)],
          [t('contracts'), format.number(Number(client.totalContracts))],
          [t('completed'), format.number(client.completedContractCount)],
          [
            t('disputes'),
            format.number(Number(client.disputeRatePercent) / 100, {
              style: 'percent',
              maximumFractionDigits: 1,
            }),
          ],
        ]}
      />
      {(client.biography || client.website) && (
        <section className="grid gap-3 bg-white p-6">
          <h2>{t('about')}</h2>
          {client.biography && (
            <p className="break-words whitespace-pre-line">{client.biography}</p>
          )}
          {client.website && <OutsideLink href={client.website} />}
        </section>
      )}
      <ReviewList reviews={client.reviews} />
    </div>
  );
}

function Loader({ id }: { id: string }) {
  const load = useCallback(() => loadClient(id), [id]);
  const { state, retry } = useResource(load);
  return (
    <Resource state={state} onRetry={retry}>
      {(client) => <Profile client={client} />}
    </Resource>
  );
}

export function PublicClient({ id }: { id: string }) {
  return <RequireSession>{() => <Loader id={id} />}</RequireSession>;
}
