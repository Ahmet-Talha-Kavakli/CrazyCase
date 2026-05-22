// i18n dictionaries. V1: TR + EN. Architecture supports RU/DE/PL additions.
export const locales = ['tr', 'en'] as const;
export type Locale = (typeof locales)[number];
export const defaultLocale: Locale = 'tr';
