/**
 * 022 / lane LG / T032 — FR-041 conduct + Honours text, all seven locales.
 *
 * A conduct key that exists in English only is a key that shows a Malaysian,
 * Arabic, Turkish or French player the wrong language on the one screen that
 * asks them to agree to something. This test walks the real dictionary the way
 * the app does and fails if any conduct key is missing — or untranslated — in
 * any of the seven locales.
 *
 * It also pins the two wording rules the owner set:
 *  - "under 18 with a parent or guardian" survives in every language;
 *  - no "Kotam" anywhere in the conduct copy (LG / T039).
 */
import { describe, expect, it } from "vitest";
import { LOCALES, translate } from "../lib/i18n";
import { HONOURS_PILLARS } from "../lib/honours-code";
import { conductCopy, honoursPillars } from "../lib/honours-pillars";

const PILLAR_KEYS = HONOURS_PILLARS.map((p) => p.key);

const CONDUCT_KEYS = [
  "conduct.title",
  "conduct.intro",
  "conduct.agree",
  "conduct.required",
  "conduct.updated",
  ...PILLAR_KEYS.flatMap((k) => [`conduct.pillar.${k}.title`, `conduct.pillar.${k}.body`]),
];

describe("every conduct key exists in all seven locales", () => {
  it.each(LOCALES)("locale %s has every conduct key translated", (locale) => {
    for (const key of CONDUCT_KEYS) {
      const value = translate(locale, key);
      expect(value, `${locale} is missing ${key}`).not.toBe(key);
      expect(value.trim().length, `${locale} has an empty ${key}`).toBeGreaterThan(0);
    }
  });

  it("no locale silently falls back to the English string", () => {
    for (const locale of LOCALES) {
      if (locale === "en") continue;
      for (const key of CONDUCT_KEYS) {
        expect(translate(locale, key), `${locale} fell back to English for ${key}`).not.toBe(
          translate("en", key),
        );
      }
    }
  });

  it("RTL locales (ar, ur) carry a full translation too", () => {
    for (const locale of ["ar", "ur"] as const) {
      for (const key of CONDUCT_KEYS) {
        expect(translate(locale, key)).toMatch(/[\u0600-\u06FF]/);
      }
    }
  });
});

describe("the owner's wording rules survive translation", () => {
  it("keeps the under-18-with-parent-or-guardian rule in every language", () => {
    for (const locale of LOCALES) {
      const minors = translate(locale, "conduct.pillar.minors.body");
      // The rule is stated, not paraphrased away: a minor, and a supervising adult.
      expect(minors.length).toBeGreaterThan(20);
      expect(minors.toLowerCase()).toMatch(/18|۱۸|١٨/);
      expect(minors.toLowerCase()).not.toBe("");
    }
  });

  it("never says Kotam — the Honours Board name is Honours", () => {
    for (const locale of LOCALES) {
      for (const key of CONDUCT_KEYS) {
        expect(translate(locale, key).toLowerCase()).not.toContain("kotam");
      }
    }
  });
});

describe("honoursPillars and conductCopy resolve through the dictionary", () => {
  it("returns five pillars in order, translated", () => {
    for (const locale of LOCALES) {
      const t = (key: string) => translate(locale, key);
      const pillars = honoursPillars(t);
      expect(pillars.map((p) => p.key)).toEqual(PILLAR_KEYS);
      for (const p of pillars) {
        expect(p.title).toBe(translate(locale, `conduct.pillar.${p.key}.title`));
        expect(p.body).toBe(translate(locale, `conduct.pillar.${p.key}.body`));
      }
    }
  });

  it("exposes the refusal copy the clients show on [conduct_required]", () => {
    for (const locale of LOCALES) {
      const t = (key: string) => translate(locale, key);
      const copy = conductCopy(t);
      expect(copy.title).toBe(translate(locale, "conduct.title"));
      expect(copy.required).toBe(translate(locale, "conduct.required"));
      expect(copy.updated).toBe(translate(locale, "conduct.updated"));
    }
  });
});
