export const LOCALES = ['en', 'bn'] as const;
export type Locale = (typeof LOCALES)[number];

export const LOCALE_COOKIE = 'skillbridge_language';

export function toLocale(value: string | undefined): Locale {
  return LOCALES.find((locale) => locale === value) ?? 'en';
}
