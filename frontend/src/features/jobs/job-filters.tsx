'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { type SyntheticEvent, useState } from 'react';

import { Button, ButtonLink } from '@/components/ui/button';
import { SelectField, TextField } from '@/components/ui/field';
import { loadCategories } from '@/lib/api/skills.api';
import type { SkillCategory } from '@/lib/api/types';
import { parseMoney } from '@/lib/money';
import { useResource } from '@/lib/use-resource';

import { type JobQuery, QUERY_KEYS, RATINGS, SORTS } from './query';

type Mistakes = Partial<Record<'q' | 'min' | 'max', 'searchShort' | 'money' | 'budgetOrder'>>;

function findMistakes({ q, min, max }: JobQuery): Mistakes {
  const low = parseMoney(min ?? '');
  const high = parseMoney(max ?? '');
  return {
    ...(q?.length === 1 && { q: 'searchShort' }),
    ...(min && low === null && { min: 'money' }),
    ...(max && high === null && { max: 'money' }),
    ...(low !== null && high !== null && high < low && { max: 'budgetOrder' }),
  };
}

function Choices({ query, categories }: { query: JobQuery; categories: SkillCategory[] }) {
  const t = useTranslations('jobs');
  return (
    <>
      <SelectField label={t('category')} name="category" defaultValue={query.category ?? ''}>
        <option value="">{t('anyCategory')}</option>
        {categories.map(({ id, name }) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </SelectField>
      <SelectField label={t('skill')} name="skill" defaultValue={query.skill ?? ''}>
        <option value="">{t('anySkill')}</option>
        {categories.map(({ id, name, skills }) => (
          <optgroup key={id} label={name}>
            {skills.map((skill) => (
              <option key={skill.id} value={skill.id}>
                {skill.name}
              </option>
            ))}
          </optgroup>
        ))}
      </SelectField>
    </>
  );
}

/** The search form. What is typed goes into the address, and the list follows the address. */
export function JobFilters({ query, isStudent }: { query: JobQuery; isStudent: boolean }) {
  const t = useTranslations('jobs');
  const rules = useTranslations('validation');
  const router = useRouter();
  const { state } = useResource(loadCategories);
  const [mistakes, setMistakes] = useState<Mistakes>({});
  const categories = state && 'data' in state ? state.data : [];
  const hasMore = QUERY_KEYS.some((key) => key !== 'q' && key !== 'sort' && query[key]);
  const textOf = (field: keyof Mistakes) => {
    const mistake = mistakes[field];
    return mistake && rules(mistake);
  };

  const search = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    const typed = new FormData(event.currentTarget);
    const next: JobQuery = {};
    for (const key of QUERY_KEYS) {
      const value = String(typed.get(key) ?? '').trim();
      if (value && value !== 'newest') next[key] = value;
    }
    const found = findMistakes(next);
    setMistakes(found);
    if (Object.keys(found).length > 0) return;
    router.push(`/jobs?${new URLSearchParams(next)}`, { scroll: false });
  };

  return (
    <form
      noValidate
      role="search"
      aria-label={t('searchLabel')}
      onSubmit={search}
      className="grid grid-cols-1 gap-4 bg-white p-6"
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-[2fr_1fr]">
        <TextField
          label={t('words')}
          name="q"
          type="search"
          maxLength={100}
          defaultValue={query.q}
          error={textOf('q')}
        />
        <SelectField label={t('sort')} name="sort" defaultValue={query.sort ?? 'newest'}>
          {SORTS.filter((sort) => isStudent || sort !== 'match_score').map((sort) => (
            <option key={sort} value={sort}>
              {t(`sorts.${sort}`)}
            </option>
          ))}
        </SelectField>
      </div>
      <details open={hasMore || undefined}>
        <summary className="text-pen w-fit py-2 font-semibold">{t('moreFilters')}</summary>
        <div className="mt-2 grid grid-cols-1 gap-4 sm:grid-cols-2">
          {/* The choice from the address can be shown only after the names have arrived. */}
          <Choices key={categories.length} query={query} categories={categories} />
          <TextField
            label={t('minBudget')}
            name="min"
            inputMode="decimal"
            defaultValue={query.min}
            error={textOf('min')}
          />
          <TextField
            label={t('maxBudget')}
            name="max"
            inputMode="decimal"
            defaultValue={query.max}
            error={textOf('max')}
          />
          <TextField
            label={t('deadlineBefore')}
            name="before"
            type="date"
            defaultValue={query.before}
          />
          <SelectField label={t('clientRating')} name="rating" defaultValue={query.rating ?? ''}>
            <option value="">{t('anyRating')}</option>
            {RATINGS.map((rating) => (
              <option key={rating} value={rating}>
                {t('ratingFrom', { rating })}
              </option>
            ))}
          </SelectField>
        </div>
      </details>
      <div className="flex flex-wrap gap-3">
        <Button type="submit">{t('search')}</Button>
        {(hasMore || query.q) && (
          <ButtonLink href="/jobs" variant="secondary">
            {t('clear')}
          </ButtonLink>
        )}
      </div>
    </form>
  );
}
