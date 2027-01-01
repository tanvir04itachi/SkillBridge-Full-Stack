'use client';

import Link from 'next/link';
import { useFormatter, useTranslations } from 'next-intl';

import { PagedList } from '@/components/ui/resource';
import { EmptyState } from '@/components/ui/states';
import { RequireSession } from '@/features/auth/require-session';
import { loadInbox } from '@/lib/api/mail.api';
import type { SimulatedEmail } from '@/lib/api/types';

/** Only links to this website can be clicked, because people can write text into a message. */
function MessageBody({ body }: { body: string }) {
  const parts = body.split(/(https?:\/\/\S+)/);
  return (
    <p className="pb-5 break-words whitespace-pre-line">
      {parts.map((part, index) => {
        const isOwnLink = part.startsWith(`${window.location.origin}/`);
        return isOwnLink ? (
          <Link
            key={index}
            href={part.slice(window.location.origin.length)}
            prefetch={false}
            className="text-pen font-semibold break-all underline"
          >
            {part}
          </Link>
        ) : (
          part
        );
      })}
    </p>
  );
}

function Messages({ rows }: { rows: SimulatedEmail[] }) {
  const t = useTranslations('inbox');
  const format = useFormatter();
  return (
    <ul className="bg-white px-5 sm:px-8">
      {rows.map(({ id, subject, recipientEmail, sentAt, body }) => (
        <li key={id} className="border-wall-deep not-first:border-t-2">
          <details>
            <summary className="py-4">
              <span className="font-semibold break-words">{subject}</span>
              <span className="text-ink-soft block break-words">
                {t('to', {
                  email: recipientEmail,
                  date: format.dateTime(new Date(sentAt), {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  }),
                })}
              </span>
            </summary>
            <MessageBody body={body} />
          </details>
        </li>
      ))}
    </ul>
  );
}

export function MailInbox() {
  const t = useTranslations('inbox');
  return (
    <RequireSession roles={['ADMIN']}>
      {() => (
        <PagedList
          loadPage={loadInbox}
          empty={<EmptyState title={t('emptyTitle')} hint={t('emptyHint')} />}
        >
          {(rows) => <Messages rows={rows} />}
        </PagedList>
      )}
    </RequireSession>
  );
}
