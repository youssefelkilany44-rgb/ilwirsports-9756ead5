import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildHreflangAlternates, countryForLegacyCitySlug } from "@/lib/seo-i18n";

describe("Spec036 R246 locale geo-canonical integrity", () => {
  it("assigns Malaysian and UK legacy cities to the actual country", () => {
    for (const city of [
      "kuala-lumpur",
      "putrajaya",
      "petaling-jaya",
      "ampang",
      "subang-jaya",
      "setapak",
    ]) {
      expect(countryForLegacyCitySlug(city)).toBe("MY");
    }
    for (const city of ["london", "manchester", "edinburgh", "cardiff", "leicester"]) {
      expect(countryForLegacyCitySlug(city)).toBe("GB");
    }
  });

  it("advertises only real same-country city translations", () => {
    const malaysia = buildHreflangAlternates("/futsal-kuala-lumpur");
    expect(malaysia.map((alt) => alt.hrefLang).sort()).toEqual(["en-MY", "ms-MY", "x-default"]);
    expect(
      malaysia.every((alt) => !alt.href.includes("/en-jp/") && !alt.href.includes("/en-kw/")),
    ).toBe(true);
    expect(buildHreflangAlternates("/en-jp/futsal-kuala-lumpur")).toEqual(malaysia);
  });

  it("keeps UK city landings in the UK hreflang market", () => {
    expect(
      buildHreflangAlternates("/football-london")
        .map((alt) => alt.hrefLang)
        .sort(),
    ).toEqual(["en-GB", "x-default"]);
    expect(
      buildHreflangAlternates("/football-edinburgh")
        .map((alt) => alt.hrefLang)
        .sort(),
    ).toEqual(["en-GB", "x-default"]);
  });

  it("does not change global club hreflang clusters", () => {
    expect(buildHreflangAlternates("/club/sample").map((alt) => alt.hrefLang)).toHaveLength(8);
  });

  it("routes cross-country city URLs permanently to their real market", () => {
    const route = readFileSync("src/routes/$locale.$sportCity.tsx", "utf8");
    expect(route).toContain("countryForLegacyCitySlug(parsed.citySlug)");
    expect(route).toContain("if (locale.country !== market)");
    expect(route).toContain("statusCode: 301");
  });
});
