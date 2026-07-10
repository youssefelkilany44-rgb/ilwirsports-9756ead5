/**
 * Integration tests — voice recognizer + synthesis switch with
 * `effectiveLocale` (chat override wins over app locale) used by
 * FloatingAskPill.
 *
 * We exercise the same helpers the component uses so a locale change
 * (app OR chat override) always reroutes both the recognizer language
 * tag and the picked synthesis voice.
 */
import { describe, it, expect } from "vitest";
import {
  recognizerLangFor,
  pickBestVoice,
  LOCALE_TO_BCP47,
  type VoiceLike,
} from "@/lib/ask-ilwir/voice-locale";
import type { Locale } from "@/lib/i18n";

const VOICES: VoiceLike[] = [
  { lang: "en-US", name: "Samantha" },
  { lang: "en-GB", name: "Daniel" },
  { lang: "ms-MY", name: "Aisyah" },
  { lang: "id-ID", name: "Damayanti" },
  { lang: "ar-SA", name: "Maged" },
  { lang: "fr-FR", name: "Amelie" },
  { lang: "tr-TR", name: "Cem" },
  { lang: "ur-PK", name: "Uzma" },
];

// Mirror of FloatingAskPill.tsx: effectiveLocale = chatLocale ?? appLocale.
function effectiveLocale(app: Locale, chat: Locale | null): Locale {
  return (chat ?? app) as Locale;
}

describe("effectiveLocale — recognizer + voice switching", () => {
  const cases: Array<{ app: Locale; chat: Locale | null; expectTag: string }> = [
    { app: "en", chat: null, expectTag: "en-MY" },
    { app: "en", chat: "ar", expectTag: "ar-SA" },
    { app: "ms", chat: null, expectTag: "ms-MY" },
    { app: "ms", chat: "fr", expectTag: "fr-FR" },
    { app: "tr", chat: "ur", expectTag: "ur-PK" },
  ];

  it.each(cases)(
    "recognizer uses %s override over app locale",
    ({ app, chat, expectTag }) => {
      const loc = effectiveLocale(app, chat);
      expect(recognizerLangFor(loc)).toBe(expectTag);
      expect(LOCALE_TO_BCP47[loc]).toBe(expectTag);
    },
  );

  it("voice re-picks when chat override changes", () => {
    const before = pickBestVoice(VOICES, effectiveLocale("en", null));
    const after = pickBestVoice(VOICES, effectiveLocale("en", "ar"));
    expect(before?.lang).toMatch(/^en/);
    expect(after?.lang).toBe("ar-SA");
    expect(before?.lang).not.toBe(after?.lang);
  });

  it("clearing chat override falls back to app locale", () => {
    const overridden = pickBestVoice(VOICES, effectiveLocale("en", "fr"));
    const cleared = pickBestVoice(VOICES, effectiveLocale("en", null));
    expect(overridden?.lang).toBe("fr-FR");
    expect(cleared?.lang).toMatch(/^en/);
  });

  it("switching app locale (no override) rewires recognizer + voice", () => {
    for (const loc of ["en", "ms", "ar", "id", "tr", "ur", "fr"] as Locale[]) {
      expect(recognizerLangFor(loc)).toBe(LOCALE_TO_BCP47[loc]);
      const v = pickBestVoice(VOICES, loc);
      expect(v).not.toBeNull();
    }
  });
});

describe("Voice fallback to Auto when locale voice missing", () => {
  it("returns null (→ caller uses Auto/default) when nothing matches", () => {
    const noneMatching: VoiceLike[] = [{ lang: "ja-JP", name: "Kyoko" }];
    expect(pickBestVoice(noneMatching, "ur")).toBeNull();
    expect(pickBestVoice(noneMatching, "fr")).toBeNull();
  });

  it("ms falls back to id-ID before giving up", () => {
    const noMs = VOICES.filter((v) => !v.lang.startsWith("ms"));
    expect(pickBestVoice(noMs, "ms")?.lang).toBe("id-ID");
  });

  it("en falls back through en-GB/en-US variants", () => {
    const onlyGB: VoiceLike[] = [{ lang: "en-GB", name: "Daniel" }];
    expect(pickBestVoice(onlyGB, "en")?.lang).toBe("en-GB");
  });

  it("base-language voice matches when region variant missing", () => {
    const baseOnly: VoiceLike[] = [{ lang: "tr", name: "Generic TR" }];
    expect(pickBestVoice(baseOnly, "tr")?.name).toBe("Generic TR");
  });

  it("empty voice list → null (caller must render Auto)", () => {
    expect(pickBestVoice([], "en")).toBeNull();
    expect(pickBestVoice([], "ar")).toBeNull();
  });
});
