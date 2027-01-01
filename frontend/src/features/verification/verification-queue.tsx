'use client';

import Link from 'next/link';
import { useFormatter, useNow, useTranslations } from 'next-intl';

import { PagedList } from '@/components/ui/resource';
import { EmptyState } from '@/components/ui/states';
import { Table } from '@/components/ui/table';
import { RequireSession } from '@/features/auth/require-session';
import type { StaffVerificationRequest } from '@/lib/api/types';
import { loadQueue } from '@/lib/api/verification.api';

function QueueTable({ rows }: { rows: StaffVerificationRequest[] }) {
  const t = useTranslations('queue');
  const format = useFormatter();
  const now = useNow();
  return (
    <div className="bg-white p-3 sm:p-6">
      <Table
        caption={t('title')}
        rows={rows}
        columns={[
          {
            header: t('student'),
            cell: ({ id, student }) => (
              <Link
                href={`/admin/verification/${id}`}
                className="text-pen inline-flex min-h-11 items-center font-semibold underline"
              >
                {student?.fullName ?? id}
              </Link>
            ),
          },
          { header: t('university'), cell: (row) => row.universityName },
          {
            header: t('sent'),
            cell: (row) => format.relativeTime(new Date(row.submittedAt), now),
          },
          { header: t('attempt'), cell: (row) => format.number(row.attemptNumber) },
        ]}
      />
    </div>
  );
}

export function VerificationQueue() {
  const t = useTranslations('queue');
  return (
    <RequireSession roles={['MODERATOR', 'ADMIN']}>
      {() => (
        <PagedList
          loadPage={loadQueue}
          empty={<EmptyState title={t('emptyTitle')} hint={t('emptyHint')} />}
        >
          {(rows) => <QueueTable rows={rows} />}
        </PagedList>
      )}
    </RequireSession>
  );
}
