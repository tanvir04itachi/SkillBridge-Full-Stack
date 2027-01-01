'use client';

import { useTranslations } from 'next-intl';
import { type ReactNode, useState } from 'react';

import { TextButton } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { Resource } from '@/components/ui/resource';
import { RequireSession } from '@/features/auth/require-session';
import {
  createCategory,
  createSkill,
  loadTaxonomy,
  updateCategory,
  updateSkill,
} from '@/lib/api/skills.api';
import type { StaffSkillCategory } from '@/lib/api/types';
import { useAction } from '@/lib/use-action';
import { useResource } from '@/lib/use-resource';

import { NameForm } from './name-form';

interface Changes {
  name?: string;
  categoryId?: string;
  isActive?: boolean;
}

/** One category or skill, with its name, and buttons to edit, hide or show it. */
function Entry({
  item,
  title,
  label,
  categoryId = '',
  categories,
  onSave,
}: {
  item: { name: string; isActive: boolean };
  title: ReactNode;
  label: string;
  categoryId?: string;
  categories?: StaffSkillCategory[];
  onSave: (changes: Changes) => Promise<unknown>;
}) {
  const t = useTranslations('skills');
  const { run, isBusy, failure } = useAction();
  const [isEditing, setIsEditing] = useState(false);
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-5">
        <div className="mr-auto min-w-0 break-words">
          {title}
          {!item.isActive && <span className="text-stamp font-semibold">{t('isHidden')}</span>}
        </div>
        <TextButton
          aria-expanded={isEditing}
          aria-label={t('editLabel', { name: item.name })}
          onClick={() => setIsEditing(!isEditing)}
        >
          {t('edit')}
        </TextButton>
        <TextButton
          isBusy={isBusy}
          aria-label={t(item.isActive ? 'hideLabel' : 'showLabel', { name: item.name })}
          onClick={() => run(() => onSave({ isActive: !item.isActive }))}
        >
          {t(item.isActive ? 'hide' : 'show')}
        </TextButton>
      </div>
      {failure && <Notice tone="error" title={failure} />}
      {isEditing && (
        <div className="bg-wall my-2 p-4">
          <NameForm
            initial={{ name: item.name, categoryId }}
            label={label}
            // A skill cannot move into a hidden category.
            categories={categories?.filter(({ id, isActive }) => isActive || id === categoryId)}
            submitLabel={t('save')}
            conflict={t('nameTaken')}
            onSave={async (values) => {
              await onSave({
                name: values.name,
                ...(values.categoryId !== categoryId && { categoryId: values.categoryId }),
              });
              setIsEditing(false);
            }}
          />
        </div>
      )}
    </>
  );
}

function Taxonomy({
  categories,
  onChanged,
}: {
  categories: StaffSkillCategory[];
  onChanged: () => Promise<void>;
}) {
  const t = useTranslations('skills');
  const then = async (work: Promise<unknown>) => {
    await work;
    await onChanged();
  };
  return (
    <div className="grid grid-cols-1 gap-8">
      <section className="grid grid-cols-1 gap-4 bg-white p-6">
        <h2>{t('newSkill')}</h2>
        <NameForm
          label={t('skillName')}
          categories={categories.filter(({ isActive }) => isActive)}
          submitLabel={t('addSkill')}
          conflict={t('nameTaken')}
          onSave={(values) => then(createSkill(values))}
        />
      </section>
      <section className="grid grid-cols-1 gap-4 bg-white p-6">
        <h2>{t('newCategory')}</h2>
        <NameForm
          label={t('categoryName')}
          submitLabel={t('addCategory')}
          conflict={t('nameTaken')}
          onSave={({ name }) => then(createCategory({ name }))}
        />
      </section>
      {categories.map((category) => (
        <section key={category.id} aria-label={category.name} className="bg-white p-6">
          <Entry
            item={category}
            title={<h2>{category.name}</h2>}
            label={t('categoryName')}
            onSave={({ name, isActive }) => then(updateCategory(category.id, { name, isActive }))}
          />
          {category.skills.length === 0 && (
            <p className="text-ink-soft mt-2">{t('emptyCategory')}</p>
          )}
          <ul>
            {category.skills.map((skill) => (
              <li key={skill.id} className="border-wall-deep border-t-2 py-1">
                <Entry
                  item={skill}
                  title={<p>{skill.name}</p>}
                  label={t('skillName')}
                  categoryId={category.id}
                  categories={categories}
                  onSave={(changes) => then(updateSkill(skill.id, changes))}
                />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function Loader() {
  const { state, reload, retry } = useResource(loadTaxonomy);
  return (
    <Resource state={state} onRetry={retry}>
      {(categories) => <Taxonomy categories={categories} onChanged={reload} />}
    </Resource>
  );
}

export function SkillAdmin() {
  return <RequireSession roles={['ADMIN']}>{() => <Loader />}</RequireSession>;
}
