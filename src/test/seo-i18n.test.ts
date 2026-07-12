import { describe, it, expect } from "vitest";
import {
  parseLocale,
  isLocaleSegment,
  negotiateLocale,
  localesForCountry,
  DEFAULT_LOCALE,
  ALL_LOCALES,
} from "@/lib/locales";
import { localizedSportName, localizedCityName, t, localizedPath } from "@/lib/seo-i18n";

describe("locales", () => {
  it("parses supported codes case-insensitively", () => {
    expect(parseLocale("en-MY")?.code).toBe("en-MY");
    expect(parseLocale("ar-ae")?.code).toBe("ar-AE");
    expect(parseLocale("zz-ZZ")).toBeNull();
  });

  it("isLocaleSegment matches BCP-47-like supported codes", () => {
    expect(isLocaleSegment("en-my")).toBe(true);
    expect(isLocaleSegment("xx-yy")).toBe(false);
    expect(isLocaleSegment("/en-my")).toBe(false);
  });

  it("negotiates from navigator languages", () => {
    expect(negotiateLocale({ navLangs: ["ar-AE", "en"] }).code).toBe("ar-AE");
    expect(negotiateLocale({ navLangs: [], countryHint: "TR" }).lang).toBe("tr");
    expect(negotiateLocale({ navLangs: [] }).code).toBe(DEFAULT_LOCALE.code);
  });

  it("ships hreflang alternates per country", () => {
    expect(
      localesForCountry("MY")
        .map((l) => l.code)
        .sort(),
    ).toEqual(["en-MY", "ms-MY"]);
    expect(localesForCountry("AE").length).toBe(2);
  });

  it("each locale has a unique BCP-47 code", () => {
    const codes = ALL_LOCALES.map((l) => l.code);
    expect(new Set(codes).size).toBe(codes.length);
  });
});

describe("seo-i18n", () => {
  it("localizes sport names with English fallback", () => {
    expect(localizedSportName("football", "tr")).toBe("Futbol");
    expect(localizedSportName("padel", "en")).toBe("Padel");
    expect(localizedSportName("unknown", "ja")).toBe("Unknown");
  });

  it("localizes city display names with title-case fallback", () => {
    expect(localizedCityName("dubai", "ar")).toBe("دبي");
    expect(localizedCityName("kuala-lumpur", "en")).toBe("Kuala Lumpur");
  });

  it("returns translated strings for known keys", () => {
    const ms = t("ms", "nearMe");
    expect(ms).toMatch(/Berdekatan/);
    const ar = t("ar", "exploreNetwork");
    expect(ar).toMatch(/استكشف/);
  });

  it("builds locale-prefixed paths", () => {
    const ae = parseLocale("ar-AE")!;
    expect(localizedPath.sportCity(ae, "padel", "dubai")).toBe("/ar-ae/padel-dubai");
    expect(localizedPath.marketHome(ae)).toBe("/ar-ae");
  });
});
