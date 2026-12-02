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
  zh: "zh-CN",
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
export type VoiceLike = { lang: string; name?: string; voiceURI?: string; default?: boolean };

/**
 * Names browsers give their good voices. A "Natural"/"Online" voice reads far
 * better than the legacy one shipped alongside it, and users recognise the
 * wording, so it breaks ties inside the same language tier.
 */
const QUALITY_MARKERS: ReadonlyArray<{ rx: RegExp; weight: number }> = [
  { rx: /\bnatural\b/i, weight: 30 },
  { rx: /\bonline\b/i, weight: 20 },
  { rx: /\b(premium|enhanced|neural)\b/i, weight: 10 },
];

/** Index of the first preference regex the tag satisfies, or -1. */
function tierFor(lang: string, prefs: readonly RegExp[]): number {
  for (let i = 0; i < prefs.length; i++) if (prefs[i].test(lang)) return i;
  return -1;
}

/**
 * Voices for `locale`, best first.
 *
 * Ordering is: language tier (exact BCP-47 tag, then the documented regional
 * fallbacks, then the bare base language), then voice quality by name, then the
 * browser's own default flag, then the order the browser handed them over. The
 * last key makes the sort stable, so an unchanged device never reshuffles.
 *
 * Voices sharing no language with the locale are dropped rather than ranked
 * last: a Japanese voice is not a worse English voice, it is not an English
 * voice.
 */
export function rankVoices<V extends VoiceLike>(
  voices: readonly V[],
  locale: Locale,
  limit = 5,
): V[] {
  if (!voices || voices.length === 0 || limit <= 0) return [];
  const prefs = voicePrefsFor(locale);

  const scored: Array<{ voice: V; tier: number; quality: number; index: number }> = [];
  for (let index = 0; index < voices.length; index++) {
    const voice = voices[index];
    const tier = tierFor(voice.lang ?? "", prefs);
    if (tier < 0) continue;

    const haystack = `${voice.name ?? ""} ${voice.voiceURI ?? ""}`;
    let quality = 0;
    for (const marker of QUALITY_MARKERS) if (marker.rx.test(haystack)) quality += marker.weight;
    if (voice.default) quality += 5;

    scored.push({ voice, tier, quality, index });
  }

  scored.sort((a, b) => a.tier - b.tier || b.quality - a.quality || a.index - b.index);
  return scored.slice(0, limit).map((s) => s.voice);
}

/**
 * Pick the best synthesis voice for a locale from a candidate list.
 * Returns `null` when nothing matches even the base language.
 */
export function pickBestVoice<V extends VoiceLike>(voices: readonly V[], locale: Locale): V | null {
  return rankVoices(voices, locale, 1)[0] ?? null;
}
