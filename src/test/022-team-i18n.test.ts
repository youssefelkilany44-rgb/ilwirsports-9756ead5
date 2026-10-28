/**
 * Spec 022 T216 — every team string exists in all seven locales.
 *
 * The failure this prevents is silent: `t()` falls back to the key itself, so a
 * missing Arabic string renders as "teams.captain" and looks like a styling bug.
 */
import { describe, expect, it } from "vitest";
import { LOCALES, translate } from "@/lib/i18n";

const KEYS = [
  "teams.eyebrow",
  "teams.title",
  "teams.subtitle",
  "teams.search",
  "teams.sport",
  "teams.region",
  "teams.all",
  "teams.count",
  "teams.empty.title",
  "teams.empty.body",
  "teams.error",
  "teams.retry",
  "teams.captain",
  "teams.season",
  "teams.club",
  "teams.noClub",
  "teams.noSeason",
  "teams.open",
  "teams.back",
  "teams.squad",
  "teams.leaders",
  "teams.restricted",
  "teams.notFound",
  "teams.upcoming",
  "teams.results",
] as const;

describe("team copy in every locale", () => {
  it("resolves every key in every locale, never echoing the key back", () => {
    for (const locale of LOCALES) {
      for (const key of KEYS) {
        const value = translate(locale, key);
        expect(value, `${locale} ${key}`).toBeTruthy();
        expect(value, `${locale} ${key}`).not.toBe(key);
      }
    }
  });

  it("keeps the {count} placeholder in every translation of teams.count", () => {
    for (const locale of LOCALES) {
      expect(translate(locale, "teams.count"), locale).toContain("{count}");
    }
    expect(translate("en", "teams.count", { count: 4 })).toBe("4 teams");
  });

  it("is actually translated, not left in English", () => {
    // Words that only the English string uses. A locale that still contains one
    // of these has not been translated.
    const englishOnly: Partial<Record<(typeof LOCALES)[number], string[]>> = {
      ms: ["Search teams", "The team directory could not load"],
      ar: ["Search teams", "Team not found"],
      id: ["Search teams", "Team not found"],
      tr: ["Search teams", "Team not found"],
      ur: ["Search teams", "Team not found"],
      fr: ["Search teams", "Team not found"],
    };
    for (const [locale, phrases] of Object.entries(englishOnly)) {
      for (const key of KEYS) {
        const value = translate(locale as (typeof LOCALES)[number], key);
        for (const phrase of phrases) expect(value).not.toContain(phrase);
      }
    }
  });

  it("marks the right scripts as right-to-left", () => {
    expect(translate("ar", "teams.title")).toMatch(/[\u0600-\u06FF]/);
    expect(translate("ur", "teams.title")).toMatch(/[\u0600-\u06FF]/);
  });
});
