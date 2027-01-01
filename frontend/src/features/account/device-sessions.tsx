'use client';

import { useFormatter, useTranslations } from 'next-intl';
import { useCallback, useEffect, useState } from 'react';

import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Notice } from '@/components/ui/notice';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { Table } from '@/components/ui/table';
import { endAllSessions, endDeviceSession, listSessions } from '@/lib/api/auth.api';
import { useFailureText } from '@/lib/api/errors';
import type { DeviceSession } from '@/lib/api/types';

import { readDevice } from './device-name';

type Loaded = { sessions: DeviceSession[] } | { error: unknown };

export function DeviceSessions() {
  const t = useTranslations('account.sessions');
  const format = useFormatter();
  const toText = useFailureText();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [asked, setAsked] = useState<DeviceSession | 'all' | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const load = useCallback(
    () =>
      listSessions().then(
        (sessions) => setLoaded({ sessions }),
        (error: unknown) => setLoaded({ error }),
      ),
    [],
  );
  useEffect(() => {
    void load();
  }, [load]);

  const nameOf = ({ userAgent }: DeviceSession): string => {
    const device = readDevice(userAgent);
    return device ? t('onSystem', device) : t('unknown');
  };

  const end = async () => {
    setIsBusy(true);
    setFailure(null);
    try {
      if (asked === 'all') await endAllSessions();
      else if (asked) {
        await endDeviceSession(asked.id);
        await load();
      }
    } catch (error) {
      setFailure(toText(error));
    } finally {
      setIsBusy(false);
      setAsked(null);
    }
  };

  const renderList = () => {
    if (!loaded) return <LoadingState />;
    if ('error' in loaded) {
      return (
        <ErrorState
          message={toText(loaded.error)}
          onRetry={() => {
            setLoaded(null);
            void load();
          }}
        />
      );
    }
    if (loaded.sessions.length === 0) {
      return <EmptyState title={t('emptyTitle')} hint={t('emptyHint')} />;
    }
    return (
      <>
        <Table
          caption={t('title')}
          rows={loaded.sessions}
          columns={[
            { header: t('device'), cell: nameOf },
            {
              header: t('lastUsed'),
              cell: (row) =>
                format.dateTime(new Date(row.createdAt), {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                }),
            },
            {
              header: t('action'),
              cell: (row) =>
                row.current ? (
                  t('current')
                ) : (
                  <button
                    type="button"
                    aria-label={t('endLabel', { device: nameOf(row) })}
                    onClick={() => setAsked(row)}
                    className="text-stamp min-h-11 font-semibold underline"
                  >
                    {t('end')}
                  </button>
                ),
            },
          ]}
        />
        <Button variant="secondary" onClick={() => setAsked('all')} className="mt-4">
          {t('endAll')}
        </Button>
      </>
    );
  };

  return (
    <section className="bg-white p-6">
      <h2>{t('title')}</h2>
      <p className="mt-1 mb-4">{t('intro')}</p>
      {failure && <Notice tone="error" title={failure} />}
      {renderList()}
      {asked && (
        <ConfirmDialog
          title={t(asked === 'all' ? 'confirmAllTitle' : 'confirmTitle')}
          message={asked === 'all' ? t('confirmAll') : t('confirmOne', { device: nameOf(asked) })}
          confirmLabel={t(asked === 'all' ? 'endAll' : 'end')}
          isBusy={isBusy}
          onConfirm={end}
          onClose={() => setAsked(null)}
        />
      )}
    </section>
  );
}
