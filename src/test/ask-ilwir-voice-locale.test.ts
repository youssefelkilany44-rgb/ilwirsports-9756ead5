/**
 * Locale ↔ voice/recognizer mapping tests.
 * Automated coverage for the QA checklist in
 * docs/qa/ask-ilwir-voice-locale.md.
 */
import { describe, it, expect } from "vitest";
import {
  LOCALE_TO_BCP47,
  voicePrefsFor,
  recognizerLangFor,
  pickBestVoice,
  type VoiceLike,
} from "@/lib/ask-ilwir/voice-locale";

describe("LOCALE_TO_BCP47", () => {
  it("covers every supported locale", () => {
    expect(Object.keys(LOCALE_TO_BCP47).sort()).toEqual(
      ["ar", "en", "fr", "id", "ms", "tr", "ur"].sort(),
    );
  });
});

describe("recognizerLangFor", () => {
  it("returns the mapped tag", () => {
    expect(recognizerLangFor("ar")).toBe("ar-SA");
    expect(recognizerLangFor("fr")).toBe("fr-FR");
  });
  it("falls back to navigator language when locale unknown", () => {
    // @ts-expect-error runtime fallback path
    expect(recognizerLangFor("zz", "de-DE")).toBe("de-DE");
  });
});

describe("voicePrefsFor / pickBestVoice", () => {
  const voices: VoiceLike[] = [
    { lang: "en-US", name: "Samantha" },
    { lang: "en-GB", name: "Daniel" },
    { lang: "ms-MY", name: "Aisyah" },
    { lang: "id-ID", name: "Damayanti" },
    { lang: "ar-SA", name: "Maged" },
    { lang: "fr-FR", name: "Amelie" },
  ];

  it("prefers exact BCP-47 match", () => {
    expect(pickBestVoice(voices, "ar")?.lang).toBe("ar-SA");
    expect(pickBestVoice(voices, "fr")?.lang).toBe("fr-FR");
  });

  it("falls back to base language when region missing", () => {
    const trOnlyBase: VoiceLike[] = [{ lang: "tr", name: "Cem" }];
    expect(pickBestVoice(trOnlyBase, "tr")?.name).toBe("Cem");
  });

  it("ms falls back through id-ID when no ms voice", () => {
    const noMs = voices.filter((v) => !v.lang.startsWith("ms"));
    expect(pickBestVoice(noMs, "ms")?.lang).toBe("id-ID");
  });

  it("returns null when nothing matches", () => {
    expect(pickBestVoice([{ lang: "ja-JP" }], "ur")).toBeNull();
  });

  it("returns null on empty voice list", () => {
    expect(pickBestVoice([], "en")).toBeNull();
  });

  it("prefs for en include en-GB / en-US fallbacks", () => {
    const rxs = voicePrefsFor("en");
    expect(rxs.some((r) => r.test("en-GB"))).toBe(true);
    expect(rxs.some((r) => r.test("en-US"))).toBe(true);
  });
});
