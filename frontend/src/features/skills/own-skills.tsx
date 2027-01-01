'use client';

import { useTranslations } from 'next-intl';

import { Button } from '@/components/ui/button';
import { SelectField } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { Resource } from '@/components/ui/resource';
import { EmptyState } from '@/components/ui/states';
import { RequireSession } from '@/features/auth/require-session';
import { addSkill, loadOwnSkills, proposeSkill } from '@/lib/api/skills.api';
import type { SkillCategory, SkillProposal, StudentSkill } from '@/lib/api/types';
import { useCheckedForm } from '@/lib/forms/use-checked-form';
import { useResource } from '@/lib/use-resource';

import { LEVELS, MAX_SKILLS } from './levels';
import { NameForm } from './name-form';
import { OwnSkill } from './own-skill';

const loadRules = async () => (await import('./schemas')).ownSkillSchema;

function AddSkill({
  owned,
  categories,
  onChanged,
}: {
  owned: StudentSkill[];
  categories: SkillCategory[];
  onChanged: () => Promise<void>;
}) {
  const t = useTranslations('skills');
  const { form, failure, isSubmitting, errorOf, onSubmit } = useCheckedForm(loadRules, {
    skillId: '',
    level: 'BEGINNER',
  });
  if (owned.length >= MAX_SKILLS) return <p>{t('full', { max: MAX_SKILLS })}</p>;

  const ownedIds = new Set(owned.map(({ skillId }) => skillId));
  const groups = categories
    .map((category) => ({
      ...category,
      skills: category.skills.filter(({ id }) => !ownedIds.has(id)),
    }))
    .filter(({ skills }) => skills.length > 0);
  const submit = onSubmit(async (values) => {
    await addSkill(values);
    await onChanged();
    form.reset();
  });
  return (
    <form noValidate onSubmit={submit} className="grid grid-cols-1 gap-4">
      {failure && <Notice tone="error" title={failure} />}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <SelectField label={t('skill')} error={errorOf('skillId')} {...form.register('skillId')}>
          <option value="">{t('chooseSkill')}</option>
          {groups.map(({ id, name, skills }) => (
            <optgroup key={id} label={name}>
              {skills.map((skill) => (
                <option key={skill.id} value={skill.id}>
                  {skill.name}
                </option>
              ))}
            </optgroup>
          ))}
        </SelectField>
        <SelectField label={t('level')} {...form.register('level')}>
          {LEVELS.map((level) => (
            <option key={level} value={level}>
              {t(`levels.${level}`)}
            </option>
          ))}
        </SelectField>
      </div>
      <Button type="submit" isBusy={isSubmitting} className="w-fit">
        {t('add')}
      </Button>
    </form>
  );
}

function Proposals({ proposals }: { proposals: SkillProposal[] }) {
  const t = useTranslations('skills');
  if (proposals.length === 0) return null;
  return (
    <ul className="mt-5">
      {proposals.map(({ id, name, status, rejectionReason }) => (
        <li key={id} className="border-wall-deep border-t-2 py-3">
          <span className="block font-semibold break-words">{name}</span>
          <span className="break-words">
            {t(`proposals.${status}`, { reason: rejectionReason ?? '' })}
          </span>
        </li>
      ))}
    </ul>
  );
}

function Loader() {
  const t = useTranslations('skills');
  const { state, reload, retry } = useResource(loadOwnSkills);
  return (
    <Resource state={state} onRetry={retry}>
      {({ skills, certificates, proposals, categories }) => (
        <div className="grid grid-cols-1 gap-8">
          <section className="grid grid-cols-1 gap-4 bg-white p-6">
            <h2>{t('addTitle')}</h2>
            <AddSkill owned={skills} categories={categories} onChanged={reload} />
          </section>
          <section className="bg-white p-6">
            <h2 className="mb-2">{t('ownTitle', { count: skills.length, max: MAX_SKILLS })}</h2>
            {skills.length === 0 && <EmptyState title={t('emptyTitle')} hint={t('emptyHint')} />}
            <ul>
              {skills.map((skill) => (
                <OwnSkill
                  key={skill.skillId}
                  skill={skill}
                  certificate={certificates.find(({ skillId }) => skillId === skill.skillId)}
                  onChanged={reload}
                />
              ))}
            </ul>
          </section>
          <section className="bg-white p-6">
            <h2>{t('proposeTitle')}</h2>
            <p className="mt-1 mb-4">{t('proposeHint')}</p>
            <NameForm
              label={t('skillName')}
              categories={categories}
              submitLabel={t('propose')}
              conflict={t('proposeConflict')}
              onSave={async (values) => {
                await proposeSkill(values);
                await reload();
              }}
            />
            <Proposals proposals={proposals} />
          </section>
        </div>
      )}
    </Resource>
  );
}

export function OwnSkills() {
  return <RequireSession roles={['STUDENT']}>{() => <Loader />}</RequireSession>;
}
