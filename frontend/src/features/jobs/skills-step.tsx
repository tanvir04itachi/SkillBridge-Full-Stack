'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { TextButton } from '@/components/ui/button';
import { SelectField } from '@/components/ui/field';
import { Resource } from '@/components/ui/resource';
import { updateJob } from '@/lib/api/jobs.api';
import { loadCategories } from '@/lib/api/skills.api';
import type { Job, JobSkill, SkillCategory } from '@/lib/api/types';
import { useCheckedForm } from '@/lib/forms/use-checked-form';
import { useResource } from '@/lib/use-resource';

import { StepForm } from './step-form';
import { useJobFailure } from './use-job-failure';

const MAX_SKILLS = 10;
const WEIGHTS = [1, 2, 3, 4, 5] as const;
const loadRules = async () => (await import('./schemas')).skillsSchema;

interface StepProps {
  job: Job;
  onSaved: (job: Job) => void;
}

function ChosenSkill({
  skill,
  onWeight,
  onRemove,
}: {
  skill: JobSkill;
  onWeight: (weight: number) => void;
  onRemove: () => void;
}) {
  const t = useTranslations('jobForm');
  const weights = useTranslations('jobs.weights');
  return (
    <li className="border-wall-deep flex flex-wrap items-end gap-x-6 gap-y-1 border-t-2 py-3">
      <div className="w-72 max-w-full">
        <SelectField
          label={t('importance', { skill: skill.name })}
          value={skill.weight}
          onChange={(event) => onWeight(Number(event.target.value))}
        >
          {WEIGHTS.map((weight) => (
            <option key={weight} value={weight}>
              {weights(`${weight}`)}
            </option>
          ))}
        </SelectField>
      </div>
      <TextButton isDanger aria-label={t('removeSkill', { skill: skill.name })} onClick={onRemove}>
        {t('remove')}
      </TextButton>
    </li>
  );
}

function Form({ job, onSaved, categories }: StepProps & { categories: SkillCategory[] }) {
  const t = useTranslations('jobForm');
  const explain = useJobFailure();
  const [skills, setSkills] = useState(job.skills);
  const [isMissing, setIsMissing] = useState(false);
  const { form, failure, isSubmitting, errorOf, onSubmit } = useCheckedForm(loadRules, {
    categoryId: job.categoryId ?? '',
  });
  const chosen = new Set(skills.map(({ skillId }) => skillId));
  const add = (id: string) => {
    const skill = categories.flatMap((category) => category.skills).find((item) => item.id === id);
    if (!skill) return;
    setSkills([...skills, { skillId: id, name: skill.name, weight: 3 }]);
    setIsMissing(false);
  };
  const submit = onSubmit(async ({ categoryId }) => {
    if (skills.length === 0) {
      setIsMissing(true);
      return;
    }
    const changes = skills.map(({ skillId, weight }) => ({ skillId, weight }));
    onSaved(await updateJob(job.id, { categoryId, skills: changes }));
  }, explain);
  return (
    <StepForm failure={failure} isSubmitting={isSubmitting} onSubmit={submit}>
      <SelectField
        label={t('category')}
        error={errorOf('categoryId')}
        {...form.register('categoryId')}
      >
        <option value="">{t('chooseCategory')}</option>
        {categories.map(({ id, name }) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </SelectField>
      {skills.length < MAX_SKILLS && (
        <SelectField
          label={t('addSkill')}
          hint={t('addSkillHint', { max: MAX_SKILLS })}
          error={isMissing ? t('skillMissing') : undefined}
          value=""
          onChange={(event) => add(event.target.value)}
        >
          <option value="">{t('chooseSkill')}</option>
          {categories.map(({ id, name, skills: options }) => (
            <optgroup key={id} label={name}>
              {options
                .filter((option) => !chosen.has(option.id))
                .map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.name}
                  </option>
                ))}
            </optgroup>
          ))}
        </SelectField>
      )}
      {skills.length > 0 && (
        <ul aria-label={t('chosenSkills')}>
          {skills.map((skill) => (
            <ChosenSkill
              key={skill.skillId}
              skill={skill}
              onWeight={(weight) =>
                setSkills(skills.map((item) => (item === skill ? { ...item, weight } : item)))
              }
              onRemove={() => setSkills(skills.filter((item) => item !== skill))}
            />
          ))}
        </ul>
      )}
    </StepForm>
  );
}

export function SkillsStep(props: StepProps) {
  const { state, retry } = useResource(loadCategories);
  return (
    <Resource state={state} onRetry={retry}>
      {(categories) => <Form {...props} categories={categories} />}
    </Resource>
  );
}
