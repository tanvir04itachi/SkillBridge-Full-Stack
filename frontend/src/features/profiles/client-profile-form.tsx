'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { Button, ButtonLink } from '@/components/ui/button';
import { TextArea, TextField } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { Resource } from '@/components/ui/resource';
import { RequireSession } from '@/features/auth/require-session';
import { toFailure } from '@/lib/api/errors';
import { loadClientEditor, saveClient } from '@/lib/api/profile.api';
import type { ClientProfile } from '@/lib/api/types';
import { orNull } from '@/lib/forms/or-null';
import { useCheckedForm } from '@/lib/forms/use-checked-form';
import { useResource } from '@/lib/use-resource';

const loadRules = async () => (await import('./schemas')).clientSchema;

function Editor({ userId, profile }: { userId: string; profile: ClientProfile }) {
  const t = useTranslations('profile');
  const [isSaved, setIsSaved] = useState(false);
  const { form, failure, isSubmitting, errorOf, onSubmit } = useCheckedForm(loadRules, {
    organizationName: profile.organizationName,
    organizationType: profile.organizationType ?? '',
    website: profile.website ?? '',
    contactPerson: profile.contactPerson ?? '',
    biography: profile.biography ?? '',
  });
  const submit = onSubmit(
    async ({ organizationName, ...values }) => {
      setIsSaved(false);
      await saveClient({
        organizationName,
        organizationType: orNull(values.organizationType),
        website: orNull(values.website),
        contactPerson: orNull(values.contactPerson),
        biography: orNull(values.biography),
      });
      setIsSaved(true);
    },
    (error) => (toFailure(error).fields.includes('website') ? t('urlRefused') : null),
  );

  return (
    <form noValidate onSubmit={submit} className="grid grid-cols-1 gap-5 bg-white p-6">
      {profile.isHidden && <Notice tone="error" title={t('hidden')} />}
      {failure && <Notice tone="error" title={failure} />}
      <TextField
        label={t('organizationName')}
        autoComplete="organization"
        error={errorOf('organizationName')}
        {...form.register('organizationName')}
      />
      <TextField
        label={t('organizationType')}
        hint={t('organizationTypeHint')}
        error={errorOf('organizationType')}
        {...form.register('organizationType')}
      />
      <TextField
        label={t('contactPerson')}
        hint={t('contactPersonHint')}
        error={errorOf('contactPerson')}
        {...form.register('contactPerson')}
      />
      <TextField
        label={t('website')}
        hint={t('urlHint')}
        type="url"
        error={errorOf('website')}
        {...form.register('website')}
      />
      <TextArea
        label={t('about')}
        hint={t('aboutHint')}
        rows={6}
        error={errorOf('biography')}
        {...form.register('biography')}
      />
      {isSaved && <Notice tone="success" title={t('saved')} />}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" isBusy={isSubmitting}>
          {t('save')}
        </Button>
        <ButtonLink href={`/clients/${userId}`} variant="secondary">
          {t('seePublicClient')}
        </ButtonLink>
      </div>
    </form>
  );
}

function Loader({ userId }: { userId: string }) {
  const { state, retry } = useResource(loadClientEditor);
  return (
    <Resource state={state} onRetry={retry}>
      {(profile) => <Editor userId={userId} profile={profile} />}
    </Resource>
  );
}

export function ClientProfileForm() {
  return <RequireSession roles={['CLIENT']}>{({ id }) => <Loader userId={id} />}</RequireSession>;
}
