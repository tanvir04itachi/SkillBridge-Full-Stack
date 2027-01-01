'use client';

import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';

import { useFailureText } from '@/lib/api/errors';
import type { Page } from '@/lib/api/types';
import { type Loaded, usePages } from '@/lib/use-resource';

import { Button } from './button';
import { Notice } from './notice';
import { ErrorState, LoadingState } from './states';

/** Shows that data is loading or has failed, and its content when it is there (UI-06). */
export function Resource<Data>({
  state,
  onRetry,
  children,
}: {
  state: Loaded<Data>;
  onRetry: () => void;
  children: (data: Data) => ReactNode;
}) {
  const toText = useFailureText();
  if (!state) return <LoadingState />;
  if ('error' in state) return <ErrorState message={toText(state.error)} onRetry={onRetry} />;
  return children(state.data);
}

/** A list that is loaded page by page. `loadPage` must stay the same between renders. */
export function PagedList<Row>({
  loadPage,
  empty,
  children,
}: {
  loadPage: (cursor?: string) => Promise<Page<Row>>;
  empty: ReactNode;
  /** Call `reload` after a change. */
  children: (rows: Row[], reload: () => Promise<void>) => ReactNode;
}) {
  const t = useTranslations('common');
  const toText = useFailureText();
  const { state, retry, reload, rows, hasMore, loadMore, isLoadingMore, moreError } =
    usePages(loadPage);
  return (
    <Resource state={state} onRetry={retry}>
      {() => (
        <div className="grid grid-cols-1 gap-4">
          {rows.length === 0 ? empty : children(rows, reload)}
          {moreError !== null && <Notice tone="error" title={toText(moreError)} />}
          <div className="flex flex-wrap gap-3">
            {hasMore && (
              <Button isBusy={isLoadingMore} onClick={loadMore}>
                {t('showMore')}
              </Button>
            )}
            <Button variant="secondary" onClick={reload}>
              {t('refresh')}
            </Button>
          </div>
        </div>
      )}
    </Resource>
  );
}
