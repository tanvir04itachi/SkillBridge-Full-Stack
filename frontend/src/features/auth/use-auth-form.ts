'use client';

import { useTranslations } from 'next-intl';
import { type SyntheticEvent, useState } from 'react';
import {
  type DefaultValues,
  type FieldError,
  type FieldErrors,
  type FieldPath,
  type FieldValues,
  type ResolverResult,
  useForm,
} from 'react-hook-form';

import { useFailureText } from '@/lib/api/errors';

import type { FormValues, ValidationKey } from './schemas';

/** Applies the rules of one form, and keeps the first mistake of each field. */
async function check<Values extends FieldValues>(
  name: keyof FormValues,
  values: Values,
): Promise<ResolverResult<Values>> {
  const { schemas } = await import('./schemas');
  const result = schemas[name].safeParse(values);
  if (result.success) return { values: result.data as unknown as Values, errors: {} };
  const errors: Record<string, FieldError> = {};
  for (const { path, message } of result.error.issues) {
    errors[path.join('.')] ??= { type: 'invalid', message };
  }
  return { values: {}, errors: errors as FieldErrors<Values> };
}

/** Form state with translated messages, shared by the sign-in and registration forms. */
export function useAuthForm<Name extends keyof FormValues>(
  name: Name,
  defaultValues: DefaultValues<FormValues[Name]>,
) {
  type Values = FormValues[Name];
  const t = useTranslations('validation');
  const toText = useFailureText();
  const [failure, setFailure] = useState<string | null>(null);
  const form = useForm<Values>({ defaultValues, resolver: (values) => check(name, values) });
  const { errors, isSubmitting } = form.formState;

  return {
    form,
    failure,
    isSubmitting,
    errorOf: (field: FieldPath<Values>): string | undefined => {
      const message = errors[field]?.message;
      return typeof message === 'string' ? t(message as ValidationKey) : undefined;
    },
    /** `explain` may return a more exact text for a failure of this form. */
    onSubmit: (
      send: (values: Values) => Promise<unknown>,
      explain: (error: unknown) => string | null = () => null,
    ) => {
      const fail = (error: unknown) => setFailure(explain(error) ?? toText(error));
      const submit = form.handleSubmit((values) => send(values).then(() => undefined, fail));
      return async (event: SyntheticEvent): Promise<void> => {
        setFailure(null);
        // The rules themselves may fail to load when the connection is lost.
        await submit(event).catch(fail);
      };
    },
  };
}
