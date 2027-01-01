'use client';

import { useFormatter, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';

import { TextButton } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { loadFile } from '@/lib/api/skills.api';
import type { JobFile } from '@/lib/api/types';
import { useAction } from '@/lib/use-action';

/** Gives a private file to the browser's downloads. */
async function download({ fileId, name }: JobFile): Promise<void> {
  const url = URL.createObjectURL(await loadFile(fileId));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function JobFiles({
  files,
  canOpen,
  children,
}: {
  files: JobFile[];
  canOpen: boolean;
  /** One more action for a file. */
  children?: (file: JobFile) => ReactNode;
}) {
  const t = useTranslations('jobs');
  const format = useFormatter();
  const { run, isBusy, failure } = useAction();
  return (
    <div className="grid grid-cols-1 gap-2">
      {failure && <Notice tone="error" title={failure} />}
      <ul>
        {files.map((file) => (
          <li
            key={file.fileId}
            className="border-wall-deep flex flex-wrap items-center gap-x-5 py-1 not-first:border-t-2"
          >
            <span className="mr-auto min-w-0 break-all">
              {t('fileName', {
                name: file.name,
                size: format.number(Math.max(1, Math.round(file.sizeBytes / 1024))),
              })}
            </span>
            {canOpen && (
              <TextButton
                aria-label={t('downloadFile', { name: file.name })}
                isBusy={isBusy}
                onClick={() => run(() => download(file))}
              >
                {t('download')}
              </TextButton>
            )}
            {children?.(file)}
          </li>
        ))}
      </ul>
    </div>
  );
}
