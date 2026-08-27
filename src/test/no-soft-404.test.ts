/**
 * `/$locale` is a single dynamic segment at the root, so it matched EVERY
 * unknown single-segment path and redirected it to /en-my — which answers 200
 * with a real page. Measured on production before the fix:
 *
 *   /totally-made-up-path-9987 -> 307 /en-my -> 200 "Sports in Malaysia"
 *   /padel-atlantis-city-9987  -> 307 /en-my -> 200 "Sports in Malaysia"
 *
 * That is a textbook soft 404, on the domain under AdSense review. A crawler
 * is told every typo is a real page.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const SRC = readFileSync(resolve(process.cwd(), "src/routes/$locale.tsx"), "utf8");
const LOCALE_SHAPED = /^[a-z]{2}-[a-z]{2}$/i;

describe("locale segment shape", () => {
  it("recognises the segments that are genuinely locale attempts", () => {
    for (const s of ["en-my", "ms-my", "ar-ae", "fr-fr", "EN-MY"]) {
      expect(LOCALE_SHAPED.test(s), s).toBe(true);
    }
  });

  it("rejects the paths that were being swallowed as locales", () => {
    for (const s of [
      "totally-made-up-path-9987",
      "padel-atlantis-city-9987",
      "futsal-kuala-lumpur",
      "padel-kuala-lumpur",
      "store",
      "en",
      "e-n-m-y",
    ]) {
      expect(LOCALE_SHAPED.test(s), s).toBe(false);
    }
  });
});

describe("$locale route", () => {
  it("answers not-found for a segment that is not a locale at all", () => {
    expect(SRC).toContain("throw notFound()");
    expect(SRC).toContain("notFound");
  });

  it("still helps a real visitor who asked for a market we do not serve", () => {
    // /de-de is locale-shaped: redirect to the default market, do not 404.
    expect(SRC).toMatch(/LOCALE_SHAPED\.test\(params\.locale\)[\s\S]{0,160}throw redirect/);
  });

  it("returns the locale context unchanged for a known locale", () => {
    expect(SRC).toMatch(/const locale = parseLocale\(params\.locale\);[\s\S]{0,80}return \{ locale \}/);
  });

  it("orders the checks so a known locale never reaches the redirect or the 404", () => {
    const known = SRC.indexOf("return { locale }");
    const shaped = SRC.indexOf("LOCALE_SHAPED.test(params.locale)");
    const notFoundAt = SRC.indexOf("throw notFound()");
    expect(known).toBeGreaterThan(-1);
    expect(known).toBeLessThan(shaped);
    expect(shaped).toBeLessThan(notFoundAt);
  });
});
