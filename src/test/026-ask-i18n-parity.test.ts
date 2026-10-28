/**
 * 026 T036 — the new Ask copy exists in all seven locales.
 *
 * Why a dedicated file: `i18n-domain-files-structure.test.ts` proves every
 * *resolved* dictionary has the English key set, but the resolver builds each
 * locale as `{ ...en, ...overrides }` — so a key the translator forgot does not
 * fail, it silently renders English. That is the exact bug this file catches,
 * scoped to the Ask domain where 026 added thirteen keys at once.
 *
 * Three things are checked per locale:
 *   1. the key set matches English exactly (missing *and* extra);
 *   2. no value is blank and no value is still the English string;
 *   3. ar and ur stay in Arabic script, because a Latin transliteration renders
 *      left-to-right inside an RTL paragraph.
 *
 * Both helpers have a negative control, so a green run means the checks can
 * actually fail.
 */
import { describe, expect, it } from "vitest";
import { askCopy } from "@/lib/i18n/domains/ask";

type Block = Record<string, string>;

const EN = askCopy.en as Block;
const TRANSLATED = ["ms", "ar", "id", "tr", "ur", "fr"] as const;

/** Keys English has that `block` does not, and keys `block` has that English does not. */
export function keyParityProblems(block: Block, english: Block): string[] {
  const expected = Object.keys(english);
  const actual = Object.keys(block);
  const problems: string[] = [];
  for (const key of expected) if (!(key in block)) problems.push(`missing ${key}`);
  for (const key of actual) if (!(key in english)) problems.push(`extra ${key}`);
  return problems;
}

/** Values that are blank, or that were never translated. */
export function untranslatedKeys(block: Block, english: Block): string[] {
  const problems: string[] = [];
  for (const [key, value] of Object.entries(block)) {
    if (!value.trim()) problems.push(`${key} blank`);
    else if (value === english[key]) problems.push(`${key} still English`);
  }
  return problems;
}

describe("026 T036 — Ask copy parity", () => {
  it("every locale defines exactly the English key set", () => {
    const problems: string[] = [];
    for (const locale of TRANSLATED) {
      for (const problem of keyParityProblems(askCopy[locale] as Block, EN)) {
        problems.push(`${locale}: ${problem}`);
      }
    }
    expect(problems).toEqual([]);
  });

  it("no locale ships a blank or untranslated string", () => {
    const problems: string[] = [];
    for (const locale of TRANSLATED) {
      for (const problem of untranslatedKeys(askCopy[locale] as Block, EN)) {
        problems.push(`${locale}: ${problem}`);
      }
    }
    expect(problems).toEqual([]);
  });

  it("ar and ur are written in Arabic script, not transliterated", () => {
    const ARABIC = /[\u0600-\u06FF]/;
    const problems: string[] = [];
    for (const locale of ["ar", "ur"] as const) {
      for (const [key, value] of Object.entries(askCopy[locale] as Block)) {
        if (!ARABIC.test(value)) problems.push(`${locale} ${key}`);
      }
    }
    expect(problems).toEqual([]);
  });

  it("NEGATIVE CONTROL: a dropped key is reported, not silently filled from English", () => {
    const { "ask.voice.noMatches": _dropped, ...partial } = askCopy.fr as Block;
    expect(keyParityProblems(partial, EN)).toEqual(["missing ask.voice.noMatches"]);
    // An extra key is equally a bug: it renders nowhere and hides a typo.
    expect(keyParityProblems({ ...(askCopy.fr as Block), "ask.voice.typo": "x" }, EN)).toEqual([
      "extra ask.voice.typo",
    ]);
  });

  it("NEGATIVE CONTROL: a string copied from English is reported", () => {
    expect(untranslatedKeys({ "ask.voice.label": EN["ask.voice.label"] }, EN)).toEqual([
      "ask.voice.label still English",
    ]);
    expect(untranslatedKeys({ "ask.voice.label": "   " }, EN)).toEqual(["ask.voice.label blank"]);
  });
});
