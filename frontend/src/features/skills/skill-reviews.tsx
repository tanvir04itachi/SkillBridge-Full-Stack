'use client';

import Link from 'next/link';
import { useFormatter, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';

import { PagedList } from '@/components/ui/resource';
import { EmptyState } from '@/components/ui/states';
import { RequireSession } from '@/features/auth/require-session';
import { DecisionForm } from '@/features/review/decision-form';
import { DocumentViewer } from '@/features/review/document-viewer';
import {
  approveItem,
  loadCertificates,
  loadFile,
  loadProposals,
  rejectItem,
} from '@/lib/api/skills.api';
import type { PendingCertificate, PendingProposal } from '@/lib/api/types';

function Item({
  kind,
  name,
  item,
  children,
  onDecided,
}: {
  kind: 'proposal' | 'certificate';
  name: string;
  item: PendingProposal | PendingCertificate;
  children?: ReactNode;
  onDecided: () => Promise<void>;
}) {
  const t = useTranslations('skillReviews');
  const format = useFormatter();
  const path = kind === 'proposal' ? 'skill-proposals' : 'skill-certificates';
  return (
    <li className="border-wall-deep not-first:border-t-2">
      <details>
        <summary className="py-4">
          <span className="font-semibold break-words">{name}</span>
          <span className="text-ink-soft block break-words">
            {t('from', {
              student: item.studentName,
              date: format.dateTime(new Date(item.createdAt), { dateStyle: 'medium' }),
            })}
          </span>
        </summary>
        <div className="grid grid-cols-1 gap-6 pb-6">
          <Link
            href={`/students/${item.studentId}`}
            className="text-pen w-fit font-semibold underline"
          >
            {t('profileOf', { student: item.studentName })}
          </Link>
          {children}
          <DecisionForm
            texts={{
              hint: t(`${kind}.hint`),
              confirmTitle: t(`${kind}.confirmTitle`),
              confirm: t(`${kind}.confirm`, { name, student: item.studentName }),
              conflict: t('conflict'),
            }}
            approve={() => approveItem(path, item.id)}
            reject={(reason) => rejectItem(path, item.id, reason)}
            onDecided={onDecided}
          />
        </div>
      </details>
    </li>
  );
}

export function SkillReviews() {
  const t = useTranslations('skillReviews');
  return (
    <RequireSession roles={['MODERATOR', 'ADMIN']}>
      {() => (
        <div className="grid grid-cols-1 gap-10">
          <section className="grid grid-cols-1 gap-4">
            <h2>{t('certificate.title')}</h2>
            <PagedList
              loadPage={loadCertificates}
              empty={<EmptyState title={t('certificate.empty')} hint={t('emptyHint')} />}
            >
              {(rows, reload) => (
                <ul className="bg-white px-6">
                  {rows.map((row) => (
                    <Item
                      key={row.id}
                      kind="certificate"
                      name={row.skillName}
                      item={row}
                      onDecided={reload}
                    >
                      <DocumentViewer
                        load={() => loadFile(row.fileId)}
                        label={t('certificateOf', { student: row.studentName })}
                        showLabel={t('showCertificate')}
                      />
                    </Item>
                  ))}
                </ul>
              )}
            </PagedList>
          </section>
          <section className="grid grid-cols-1 gap-4">
            <h2>{t('proposal.title')}</h2>
            <PagedList
              loadPage={loadProposals}
              empty={<EmptyState title={t('proposal.empty')} hint={t('emptyHint')} />}
            >
              {(rows, reload) => (
                <ul className="bg-white px-6">
                  {rows.map((row) => (
                    <Item
                      key={row.id}
                      kind="proposal"
                      name={row.name}
                      item={row}
                      onDecided={reload}
                    />
                  ))}
                </ul>
              )}
            </PagedList>
          </section>
        </div>
      )}
    </RequireSession>
  );
}
