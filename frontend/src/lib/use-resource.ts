import { useCallback, useEffect, useState } from 'react';

import type { Page } from '@/lib/api/types';

export type Loaded<Data> = { data: Data } | { error: unknown } | null;

/** Loads data when the component appears. `load` must stay the same between renders. */
export function useResource<Data>(load: () => Promise<Data>) {
  const [state, setState] = useState<Loaded<Data>>(null);
  const reload = useCallback(
    () =>
      load().then(
        (data) => setState({ data }),
        (error: unknown) => setState({ error }),
      ),
    [load],
  );
  useEffect(() => {
    void reload();
  }, [reload]);

  return {
    state,
    /** Keeps the old data on the screen until the new data arrives. */
    reload,
    retry: () => {
      setState(null);
      void reload();
    },
  };
}

/** A list that grows with "Show more". */
export function usePages<Row>(loadPage: (cursor?: string) => Promise<Page<Row>>) {
  const [older, setOlder] = useState<Page<Row>[]>([]);
  const [moreError, setMoreError] = useState<unknown>(null);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const loadFirst = useCallback(async () => {
    const page = await loadPage();
    setOlder([]);
    return page;
  }, [loadPage]);
  const first = useResource(loadFirst);

  const pages = first.state && 'data' in first.state ? [first.state.data, ...older] : [];
  const cursor = pages.at(-1)?.meta.nextCursor ?? null;
  return {
    ...first,
    rows: pages.flatMap((page) => page.data),
    hasMore: cursor !== null,
    isLoadingMore,
    moreError,
    loadMore: async () => {
      if (!cursor) return;
      setIsLoadingMore(true);
      setMoreError(null);
      try {
        const page = await loadPage(cursor);
        setOlder((known) => [...known, page]);
      } catch (error) {
        setMoreError(error);
      } finally {
        setIsLoadingMore(false);
      }
    },
  };
}
