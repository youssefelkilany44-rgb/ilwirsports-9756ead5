/**
 * Voice + locale glue for the Ask ILWIR companion.
 * Extracted from FloatingAskPill so it can be unit-tested and reused
 * by walkthrough dictionaries.
 */
import type { Locale } from "@/lib/i18n";

/** BCP-47 preferred tag per app locale. */
export const LOCALE_TO_BCP47: Record<Locale, string> = {
  en: "en-MY",
  ms: "ms-MY",
  ar: "ar-SA",
  id: "id-ID",
  tr: "tr-TR",
  ur: "ur-PK",
  fr: "fr-FR",
};

/** Ordered list of language-tag regex prefixes to try when picking a voice. */
export function voicePrefsFor(locale: Locale): RegExp[] {
  const primary = LOCALE_TO_BCP47[locale] ?? "en-US";
  const base = primary.split("-")[0];
  const extras: string[] = [];
  if (locale === "en") extras.push("en-GB", "en-US");
  if (locale === "ms") extras.push("id-ID"); // similar phonology fallback
  return [primary, ...extras, base].map((p) => new RegExp(`^${p}`, "i"));
}

/** Return the recognizer language tag for a locale (with browser fallback). */
export function recognizerLangFor(locale: Locale, navigatorLang?: string): string {
  return LOCALE_TO_BCP47[locale] || navigatorLang || "en-US";
}

/** Minimal shape of a SpeechSynthesisVoice we need for picking. */
export type VoiceLike = { lang: string; name?: string; default?: boolean };

/**
 * Pick the best synthesis voice for a locale from a candidate list.
 * Returns `null` when nothing matches even the base language.
 */
export function pickBestVoice<V extends VoiceLike>(voices: readonly V[], locale: Locale): V | null {
  if (!voices || voices.length === 0) return null;
  for (const rx of voicePrefsFor(locale)) {
    const hit = voices.find((v) => rx.test(v.lang));
    if (hit) return hit;
  }
  return null;
}
