import { describe, expect, it } from "vitest";
import { DOMAIN_DICTIONARIES } from "@/lib/i18n-domain-resources";
import { LOCALES, translate, translationCoverage } from "@/lib/i18n";

describe("domain localization coverage", () => {
  it("keeps Store, Clubs, and Leagues keys complete and non-empty in every locale", () => {
    const required = Object.keys(DOMAIN_DICTIONARIES.en).sort();
    for (const locale of LOCALES) {
      const dictionary = DOMAIN_DICTIONARIES[locale];
      expect(Object.keys(dictionary).sort(), locale).toEqual(required);
      expect(
        required.filter((key) => !dictionary[key as keyof typeof dictionary]?.trim()),
        locale,
      ).toEqual([]);
    }
  });

  it("interpolates localized accessibility copy", () => {
    expect(translate("fr", "leagues.openAria", { name: "Paris Padel" })).toContain("Paris Padel");
    expect(translate("ar", "leagues.openAria", { name: "دوري جدة" })).toContain("دوري جدة");
  });

  it("reports the legacy dictionary gap instead of hiding it", () => {
    expect(translationCoverage("ms").missing).toEqual([]);
    expect(translationCoverage("ar").missing).toEqual([]);
    for (const locale of ["id", "tr", "ur", "fr"] as const) {
      expect(translationCoverage(locale).missing.length).toBeGreaterThan(0);
      expect(translationCoverage(locale).identicalToEnglish.length).toBeGreaterThan(0);
    }
  });
});
