'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { useFailureText } from '@/lib/api/errors';
import { loadDocument } from '@/lib/api/verification.api';

interface Shown {
  url: string;
  isPdf: boolean;
}

/** Loads the document only after a click, because every view is recorded (LEG-07). */
export function DocumentViewer({ requestId, name }: { requestId: string; name: string }) {
  const t = useTranslations('review');
  const toText = useFailureText();
  const [shown, setShown] = useState<Shown | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  // Frees the copy in memory when the page is left.
  useEffect(() => () => void (shown && URL.revokeObjectURL(shown.url)), [shown]);

  const show = async () => {
    setIsBusy(true);
    setFailure(null);
    try {
      const document = await loadDocument(requestId);
      setShown({
        url: URL.createObjectURL(document),
        isPdf: document.type === 'application/pdf',
      });
    } catch (error) {
      setFailure(toText(error));
    } finally {
      setIsBusy(false);
    }
  };

  if (!shown) {
    return (
      <div className="grid justify-items-start gap-3">
        <p>{t('recorded')}</p>
        {failure && <Notice tone="error" title={failure} />}
        <Button variant="secondary" isBusy={isBusy} onClick={show}>
          {t('showDocument')}
        </Button>
      </div>
    );
  }
  const label = t('documentOf', { name });
  return (
    <div className="grid justify-items-start gap-2">
      {shown.isPdf ? (
        <iframe src={shown.url} title={label} className="border-line h-[32rem] w-full border-2" />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element -- A private file in memory.
        <img src={shown.url} alt={label} className="border-line max-h-[32rem] border-2" />
      )}
      <a
        href={shown.url}
        target="_blank"
        className="text-pen inline-flex min-h-11 items-center font-semibold underline"
      >
        {t('openDocument')}
      </a>
    </div>
  );
}
