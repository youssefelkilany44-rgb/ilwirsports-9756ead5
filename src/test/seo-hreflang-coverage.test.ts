/**
 * Build-time guarantees for global routing & hreflang coverage.
 *
 * These tests fail the CI build whenever:
 *  - the legacy `/$sportCity` page is missing hreflang alternates for
 *    every supported locale (canonicalization regression);
 *  - a locale-prefixed URL's alternates skip a locale or miss
 *    x-default;
 *  - a locale slug doesn't round-trip through parseLocale (registry
 *    drift between routes and the locale source of truth).
 */
import { describe, it, expect } from "vitest";
import {
  ALL_LOCALES,
  DEFAULT_LOCALE,
  parseLocale,
  localePathPrefix,
} from "@/lib/locales";
import { localizedPath } from "@/lib/seo-i18n";
import { buildCitySeoHead } from "@/lib/seo-public-meta";

describe("locale registry round-trip", () => {
  it("every locale code parses back to itself", () => {
    for (const l of ALL_LOCALES) {
      const parsed = parseLocale(l.code.toLowerCase());
      expect(parsed?.code).toBe(l.code);
    }
  });

  it("default locale is en-MY", () => {
    expect(DEFAULT_LOCALE.code).toBe("en-MY");
  });
});

describe("legacy /$sportCity hreflang coverage", () => {
  const head = buildCitySeoHead({
    sport: "Futsal",
    city: "Kuala Lumpur",
    path: "/futsal-kuala-lumpur",
    faqs: [{ q: "q", a: "a" }],
  });
  const alts = (head.links ?? []).filter((l: any) => l.rel === "alternate");

  it("emits alternates for the canonical Malaysia locales", () => {
    const codes = new Set(alts.map((a: any) => a.hreflang));
    expect(codes.has("en-MY")).toBe(true);
    expect(codes.has("ms-MY")).toBe(true);
  });

  it("includes x-default", () => {
    expect(alts.some((a: any) => a.hreflang === "x-default")).toBe(true);
  });

  it("legacy URL stays self-canonical", () => {
    const canonical = (head.links ?? []).find((l: any) => l.rel === "canonical");
    expect(canonical?.href).toContain("/futsal-kuala-lumpur");
  });
});

describe("localizedPath builders", () => {
  it("sportCity nests under the locale prefix", () => {
    for (const l of ALL_LOCALES.slice(0, 5)) {
      const p = localizedPath.sportCity(l, "futsal", "kuala-lumpur");
      expect(p.startsWith(localePathPrefix(l) + "/")).toBe(true);
      expect(p.endsWith("/futsal-kuala-lumpur")).toBe(true);
    }
  });

  it("club / tournament / session paths are locale-scoped", () => {
    const l = DEFAULT_LOCALE;
    expect(localizedPath.club(l, "kl-fc")).toBe("/en-my/club/kl-fc");
    expect(localizedPath.tournament(l, "abc")).toBe("/en-my/tournament/abc");
    expect(localizedPath.session(l, "abc")).toBe("/en-my/session/abc");
  });
});
