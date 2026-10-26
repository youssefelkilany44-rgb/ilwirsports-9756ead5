import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * 2026-10-26: 33 translated `league.captain.*` keys were inserted ABOVE `...en,` in six locale objects,
 * so the English values silently overwrote every translation (TypeScript flagged 198 TS2783 errors).
 * In each non-English locale object, nothing may be declared before the `...en` spread.
 */
describe("locale dictionaries declare translations after the English spread", () => {
  const src = readFileSync("src/lib/i18n-domain-resources.ts", "utf8").split("\n");

  it.each(["ms", "ar", "id", "tr", "ur", "fr"])("%s has no keys above ...en", (locale) => {
    const start = src.findIndex((line) => line === `const ${locale}: DomainDictionary = {`);
    expect(start, `locale object for ${locale}`).toBeGreaterThanOrEqual(0);
    const spread = src.findIndex((line, i) => i > start && line.trim() === "...en,");
    expect(spread, `...en spread in ${locale}`).toBeGreaterThan(start);
    const before = src.slice(start + 1, spread).filter((line) => /^\s*"[^"]+":/.test(line));
    expect(before, `${locale} keys declared before ...en would be overwritten by English`).toEqual([]);
  });
});
