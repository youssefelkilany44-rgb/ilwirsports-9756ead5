// 021 T012 / FR-001, FR-040 — navigation preserves intent without corrupting state.
// A deep link uses only real translated twins; an explicit choice updates the
// cookie and the actual route; a deep link never persists a choice.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ALL_LOCALES, localePathPrefix, parseLocale } from "@/lib/locales";
import { LOCALES } from "@/lib/i18n";

const ROOT = join(__dirname, "..", "..");
const read = (file: string) => readFileSync(join(ROOT, file), "utf8");

describe("021 T012 locale navigation", () => {
  it("every UI language has at least one registered market twin", () => {
    const marketLangs = new Set(ALL_LOCALES.map((locale) => locale.lang));
    for (const lang of LOCALES) expect(marketLangs.has(lang as never), lang).toBe(true);
  });

  it("the switcher offers only registered locales and links by real code", () => {
    const src = read("src/components/seo/PageLocaleSwitcher.tsx");
    expect(src).toContain("ALL_LOCALES");
    expect(src).toContain("hrefLang={l.code}");
    // No invented locale codes and no prefix built from a guess.
    expect(src).not.toMatch(/`\/(en|ms|ar|id|tr|ur|fr)-\$\{/);
  });

  it("the locale route parses the segment and falls back instead of inventing one", () => {
    const src = read("src/routes/$locale.tsx");
    expect(src).toContain("parseLocale(params.locale)");
    expect(src).toContain("DEFAULT_LOCALE");
    expect(parseLocale("not-a-locale")).toBeNull();
    expect(parseLocale("en-my")?.code.toLowerCase()).toBe("en-my");
  });

  it("a deep link is a path, never a persisted choice", () => {
    for (const file of ["src/routes/$locale.tsx", "src/components/seo/PageLocaleSwitcher.tsx"]) {
      const src = read(file);
      expect(src, file).not.toMatch(/persistLocaleCookie|document\.cookie\s*=/);
    }
  });

  it("an explicit choice writes the cookie through the store action", () => {
    const src = read("src/lib/i18n.tsx");
    expect(src).toMatch(/setLocale: \(locale\) => \{/);
    expect(src).toContain("persistLocaleCookie(locale)");
  });

  it("localePathPrefix round-trips a registered locale", () => {
    const locale = ALL_LOCALES[0];
    expect(localePathPrefix(locale)).toBe(`/${locale.code.toLowerCase()}`);
  });
});
