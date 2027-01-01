import { useState } from 'react';

import { useFailureText } from '@/lib/api/errors';

/** Runs one request at a time and keeps the text of its failure. */
export function useAction() {
  const toText = useFailureText();
  const [isBusy, setIsBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  return {
    isBusy,
    failure,
    /** `explain` may return a more exact text. Answers whether the work succeeded. */
    run: async (
      work: () => Promise<unknown>,
      explain: (error: unknown) => string | null = () => null,
    ): Promise<boolean> => {
      setIsBusy(true);
      setFailure(null);
      try {
        await work();
        return true;
      } catch (error) {
        setFailure(explain(error) ?? toText(error));
        return false;
      } finally {
        setIsBusy(false);
      }
    },
  };
}
