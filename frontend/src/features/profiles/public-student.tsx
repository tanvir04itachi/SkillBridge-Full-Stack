'use client';

import { useFormatter, useTranslations } from 'next-intl';
import { useCallback } from 'react';

import { Facts } from '@/components/ui/facts';
import { Resource } from '@/components/ui/resource';
import { loadStudent } from '@/lib/api/profile.api';
import type { PublicStudent as Student } from '@/lib/api/types';
import { useResource } from '@/lib/use-resource';

import { OutsideLink, ReviewList, TrustLabel, useRatingText } from './reputation';

function trustOf({ isVerifiedStudent, isAlumni }: Student) {
  if (isVerifiedStudent) return 'verified';
  return isAlumni ? 'graduate' : 'notVerified';
}

function Profile({ student }: { student: Student }) {
  const t = useTranslations('publicProfile');
  const skillTexts = useTranslations('skills');
  const profile = useTranslations('profile');
  const format = useFormatter();
  const ratingText = useRatingText();
  const trust = trustOf(student);
  const studies = [student.programme, student.batch && t('batch', { batch: student.batch })];
  const facts: [string, string][] = [
    [t('rating'), ratingText(student.ratingAverage, student.ratingCount)],
    [
      profile('availability'),
      student.isOnStudyBreak
        ? t('studyBreak')
        : profile(`availabilities.${student.availabilityStatus}`),
    ],
    [t('completed'), format.number(student.completedContractCount)],
    [t('withdrawn'), format.number(student.withdrawnContractCount)],
    [t('missed'), format.number(student.missedDeadlineCount)],
  ];
  return (
    <div className="grid grid-cols-1 gap-8">
      <header className="grid gap-3">
        <h1 className="text-3xl break-words sm:text-4xl">{student.displayName}</h1>
        <TrustLabel isStrong={trust === 'verified'}>{t(trust)}</TrustLabel>
        {student.universityName && <p className="text-xl">{student.universityName}</p>}
        {studies.some(Boolean) && <p>{studies.filter(Boolean).join(', ')}</p>}
      </header>
      <Facts facts={facts} />
      {(student.biography || student.portfolioUrl) && (
        <section className="grid gap-3 bg-white p-6">
          <h2>{t('about')}</h2>
          {student.biography && (
            <p className="break-words whitespace-pre-line">{student.biography}</p>
          )}
          {student.portfolioUrl && <OutsideLink href={student.portfolioUrl} />}
        </section>
      )}
      <section className="bg-white p-6">
        <h2>{t('skills')}</h2>
        {student.skills.length === 0 && <p className="text-ink-soft mt-2">{t('noSkills')}</p>}
        <ul className="sm:columns-2">
          {student.skills.map((skill) => (
            <li key={skill.skillId} className="break-inside-avoid py-2">
              <span className="block font-semibold break-words">{skill.name}</span>
              <span className="text-ink-soft">
                {t('skillDetail', {
                  level: skillTexts(`levels.${skill.level}`),
                  evidence: skillTexts(`evidence.${skill.evidenceSource}`),
                })}
              </span>
            </li>
          ))}
        </ul>
      </section>
      {student.portfolio.length > 0 && (
        <section className="bg-white p-6">
          <h2>{t('work')}</h2>
          <ul>
            {student.portfolio.map((item) => (
              <li key={item.contractId} className="py-2">
                <span className="block font-semibold break-words">{item.title}</span>
                <span className="text-ink-soft">
                  {format.dateTime(new Date(item.completedAt), { dateStyle: 'long' })}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <ReviewList reviews={student.reviews} />
    </div>
  );
}

export function PublicStudent({ id }: { id: string }) {
  const load = useCallback(() => loadStudent(id), [id]);
  const { state, retry } = useResource(load);
  return (
    <Resource state={state} onRetry={retry}>
      {(student) => <Profile student={student} />}
    </Resource>
  );
}
