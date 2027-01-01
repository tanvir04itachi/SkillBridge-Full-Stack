'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { useAction } from '@/lib/use-action';

interface Shown {
  url: string;
  isPdf: boolean;
}

/** Shows a private picture or PDF. It is loaded only after a click. */
export function DocumentViewer({
  load,
  label,
  showLabel,
  note,
}: {
  load: () => Promise<Blob>;
  /** Describes the document for screen readers. */
  label: string;
  showLabel: string;
  note?: string;
}) {
  const t = useTranslations('review');
  const [shown, setShown] = useState<Shown | null>(null);
  const { run, isBusy, failure } = useAction();

  // Frees the copy in memory when the page is left.
  useEffect(() => () => void (shown && URL.revokeObjectURL(shown.url)), [shown]);

  const show = () =>
    run(async () => {
      const document = await load();
      setShown({
        url: URL.createObjectURL(document),
        isPdf: document.type === 'application/pdf',
      });
    });

  if (!shown) {
    return (
      <div className="grid justify-items-start gap-3">
        {note && <p>{note}</p>}
        {failure && <Notice tone="error" title={failure} />}
        <Button variant="secondary" isBusy={isBusy} onClick={show}>
          {showLabel}
        </Button>
      </div>
    );
  }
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
