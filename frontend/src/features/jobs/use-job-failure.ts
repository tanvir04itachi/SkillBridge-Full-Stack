import { useTranslations } from 'next-intl';

import { toFailure } from '@/lib/api/errors';

/** The backend explains a refusal only in English. These are the ones a client can solve. */
const KNOWN = [
  { key: 'minBudget', pattern: /minimum budget is BDT ([\d.]+)/ },
  { key: 'openLimit', pattern: /can have (\d+) open jobs/ },
  { key: 'words', pattern: /because of: (.+)\. Change/ },
  { key: 'checking', pattern: /moderator is (?:still )?checking/ },
  { key: 'hasBids', pattern: /edited only as a draft/ },
  { key: 'deadline', pattern: /deadline must be in the future/ },
  { key: 'incomplete', pattern: /Complete the job/ },
  { key: 'fileLimit', pattern: /can have (\d+) attachments/ },
] as const;

export function useJobFailure() {
  const t = useTranslations('jobs.failures');
  return (error: unknown): string | null => {
    const { status, detail } = toFailure(error);
    if (status === 413) return t('fileSize');
    if (status === 415) return t('fileType');
    for (const { key, pattern } of KNOWN) {
      const found = detail?.match(pattern);
      if (found) return t(key, { value: found[1] ?? '' });
    }
    return status === 409 ? t('changed') : null;
  };
}
