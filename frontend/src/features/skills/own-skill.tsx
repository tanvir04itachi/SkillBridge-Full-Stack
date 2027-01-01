'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { TextButton } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { SelectField } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { changeLevel, removeSkill } from '@/lib/api/skills.api';
import type { CertificateState, SkillLevel, StudentSkill } from '@/lib/api/types';
import { useAction } from '@/lib/use-action';

import { CertificateForm } from './certificate-form';
import { LEVELS } from './levels';

function CertificateStatus({ certificate }: { certificate: CertificateState }) {
  const t = useTranslations('skills');
  if (certificate.status === 'PENDING') return <p>{t('certificateWaiting')}</p>;
  if (certificate.status === 'APPROVED') return null;
  return <p>{t('certificateRejected', { reason: certificate.rejectionReason ?? '' })}</p>;
}

export function OwnSkill({
  skill,
  certificate,
  onChanged,
}: {
  skill: StudentSkill;
  certificate?: CertificateState;
  onChanged: () => Promise<void>;
}) {
  const t = useTranslations('skills');
  const { run, isBusy, failure } = useAction();
  const [isAsking, setIsAsking] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  // A certificate adds nothing when the evidence is already as strong.
  const mayUpload =
    certificate?.status !== 'PENDING' &&
    (skill.evidenceSource === 'SELF_DECLARED' || skill.evidenceSource === 'QUIZ_ASSESSED');

  return (
    <li className="border-wall-deep grid grid-cols-1 gap-3 py-5 not-first:border-t-2">
      <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-[1fr_16rem]">
        <div className="min-w-0">
          <h3 className="break-words">{skill.name}</h3>
          <p className="text-ink-soft first-letter:uppercase">
            {t(`evidence.${skill.evidenceSource}`)}
          </p>
        </div>
        <SelectField
          label={t('levelOf', { skill: skill.name })}
          value={skill.level}
          disabled={isBusy}
          onChange={(event) =>
            run(async () => {
              await changeLevel(skill.skillId, event.target.value as SkillLevel);
              await onChanged();
            })
          }
        >
          {LEVELS.map((level) => (
            <option key={level} value={level}>
              {t(`levels.${level}`)}
            </option>
          ))}
        </SelectField>
      </div>
      {failure && <Notice tone="error" title={failure} />}
      {certificate && <CertificateStatus certificate={certificate} />}
      <div className="flex flex-wrap gap-x-6">
        {mayUpload && (
          <TextButton
            aria-expanded={isUploading}
            aria-label={t('addCertificateLabel', { skill: skill.name })}
            onClick={() => setIsUploading(!isUploading)}
          >
            {t('addCertificate')}
          </TextButton>
        )}
        <TextButton
          isDanger
          aria-label={t('removeLabel', { skill: skill.name })}
          onClick={() => setIsAsking(true)}
        >
          {t('remove')}
        </TextButton>
      </div>
      {isUploading && mayUpload && (
        <CertificateForm
          skill={skill}
          onSent={async () => {
            await onChanged();
            setIsUploading(false);
          }}
        />
      )}
      {isAsking && (
        <ConfirmDialog
          title={t('removeTitle')}
          message={t('removeText', { skill: skill.name })}
          confirmLabel={t('remove')}
          isBusy={isBusy}
          onConfirm={async () => {
            await run(async () => {
              await removeSkill(skill.skillId);
              await onChanged();
            });
            setIsAsking(false);
          }}
          onClose={() => setIsAsking(false)}
        />
      )}
    </li>
  );
}
