/**
 * Shared i18n types.
 *
 * Kept in their own module so the generated per-locale dictionary modules can
 * import them without a cycle through `@/lib/i18n`.
 */
export const LOCALES = ["en", "ms", "ar", "id", "tr", "ur", "fr", "zh"] as const;
export type Locale = (typeof LOCALES)[number];
export type Dict = Record<string, string>;
