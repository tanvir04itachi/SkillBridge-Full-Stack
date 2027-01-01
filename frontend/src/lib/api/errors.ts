import type { AxiosError } from 'axios';
import { useTranslations } from 'next-intl';

interface Problem {
  type?: string;
  detail?: string;
  errors?: { field: string; message: string }[];
}

export interface ApiFailure {
  status: number | null;
  /** Last part of the problem type, such as "two-factor-required". */
  kind: string;
  detail: string | null;
  fields: string[];
}

export function toFailure(error: unknown): ApiFailure {
  // Only a type is imported, because the client is loaded with the first request.
  const response = (error as Partial<AxiosError<Problem>> | null)?.response;
  return {
    status: response?.status ?? null,
    kind: response?.data?.type?.split('/').pop() ?? '',
    detail: response?.data?.detail ?? null,
    fields: response?.data?.errors?.map((item) => item.field) ?? [],
  };
}

/** The backend answers 401 for an old or used e-mail link, and 400 for a damaged one. */
export const isBadLink = (status: number | null): boolean => status === 401 || status === 400;

/** Describes a failure in the chosen language, and always says what to do next (NFR-03). */
export function useFailureText(): (error: unknown) => string {
  const t = useTranslations('errors');
  return (error) => {
    const { status } = toFailure(error);
    if (status === null) return t('offline');
    if (status === 429) return t('tooMany');
    if (status === 401) return t('signedOut');
    if (status === 403) return t('notAllowed');
    if (status === 404) return t('missing');
    if (status >= 500) return t('server');
    return t('invalid');
  };
}
