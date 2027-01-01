'use client';

import { type Messages, useTranslations } from 'next-intl';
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

/** Messages of the rules are keys of "validation" in the locale files. */
export type ValidationKey = keyof Messages['validation'];

/** The part of a Zod schema that a form needs. */
interface Rules<Values> {
  safeParse(
    values: unknown,
  ):
    | { success: true; data: Values }
    | { success: false; error: { issues: { path: PropertyKey[]; message: string }[] } };
}

/** Keeps the first mistake of each field. */
function toResult<Values extends FieldValues>(
  rules: Rules<Values>,
  values: unknown,
): ResolverResult<Values> {
  const result = rules.safeParse(values);
  if (result.success) return { values: result.data, errors: {} };
  const errors: Record<string, FieldError> = {};
  for (const { path, message } of result.error.issues) {
    errors[path.join('.')] ??= { type: 'invalid', message };
  }
  return { values: {}, errors: errors as FieldErrors<Values> };
}

/**
 * Form state with translated messages. The rules are loaded when the form is sent, so that the
 * pages open faster (NFR-09).
 */
export function useCheckedForm<Values extends FieldValues>(
  loadRules: () => Promise<Rules<Values>>,
  defaultValues: NoInfer<DefaultValues<Values>>,
) {
  const t = useTranslations('validation');
  const toText = useFailureText();
  const [failure, setFailure] = useState<string | null>(null);
  const form = useForm<Values>({
    defaultValues,
    resolver: async (values) => toResult(await loadRules(), values),
  });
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
