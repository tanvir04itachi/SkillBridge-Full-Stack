'use client';

import { useTranslations } from 'next-intl';

import { Button } from '@/components/ui/button';
import { FileField } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { toFailure } from '@/lib/api/errors';
import { sendCertificate } from '@/lib/api/skills.api';
import type { StudentSkill } from '@/lib/api/types';
import { useCheckedForm } from '@/lib/forms/use-checked-form';

const loadRules = async () => (await import('./schemas')).certificateSchema;

export function CertificateForm({
  skill,
  onSent,
}: {
  skill: StudentSkill;
  onSent: () => Promise<void>;
}) {
  const t = useTranslations('skills');
  const form = useTranslations('verification.form');
  const checked = useCheckedForm(loadRules, {});
  const submit = checked.onSubmit(
    async ({ document }) => {
      await sendCertificate(skill.skillId, document[0]!);
      await onSent();
    },
    (error) => {
      const { status } = toFailure(error);
      if (status === 409) return t('certificateWaiting');
      return status === 413 || status === 415 ? form('fileRefused') : null;
    },
  );
  return (
    <form noValidate onSubmit={submit} className="bg-wall grid grid-cols-1 gap-3 p-4">
      {checked.failure && <Notice tone="error" title={checked.failure} />}
      <FileField
        label={t('certificateOf', { skill: skill.name })}
        hint={t('certificateHint')}
        accept="image/jpeg,image/png,application/pdf"
        error={checked.errorOf('document')}
        {...checked.form.register('document')}
      />
      <Button type="submit" isBusy={checked.isSubmitting} className="w-fit">
        {t('sendCertificate')}
      </Button>
    </form>
  );
}
