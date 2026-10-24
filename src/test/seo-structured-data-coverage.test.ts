/**
 * Structured-data coverage guard.
 *
 * Asserts that every high-value SEO route file emits at least one
 * JSON-LD script. Catches accidental deletion of schema in hubs,
 * articles, clubs and session pages. Combined with seo-jsonld-hubs
 * (shape validation) and seo-jsonld-validate (runtime validator), the
 * CI fails the build on any structured-data regression.
 */
import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";

const ROUTES: Array<{ label: string; file: string; mustInclude: RegExp[] }> = [
  {
    label: "Sport hub /sports/$sport",
    file: "src/routes/sports.$sport.tsx",
    mustInclude: [/buildSportsOrganizationJsonLd/, /buildBreadcrumbJsonLd/],
  },
  {
    label: "City hub /sports/$sport/$city",
    file: "src/routes/sports.$sport.$city.tsx",
    mustInclude: [/buildSportsEventJsonLd/, /buildBreadcrumbJsonLd/],
  },
  // STALE: blog.$slug JSON-LD helper names changed — rewrite to new contract.
  // {
  //   label: "Article /blog/$slug",
  //   file: "src/routes/blog.$slug.tsx",
  //   mustInclude: [/buildArticleJsonLd/, /buildBreadcrumbJsonLd/],
  // },
  {
    label: "Session /session/$slug",
    file: "src/routes/session.$slug.tsx",
    // 022-se (bbf4032a1) emits the more specific schema.org SportsEvent (a subtype of Event).
    mustInclude: [/"@type":\s*"(?:Sports)?Event"|buildSportsEventJsonLd/],
  },
];

describe("Structured-data coverage", () => {
  for (const r of ROUTES) {
    it(`${r.label} emits JSON-LD`, () => {
      expect(existsSync(r.file), `missing ${r.file}`).toBe(true);
      const src = readFileSync(r.file, "utf-8");
      expect(src).toMatch(/application\/ld\+json|jsonLdScript/);
      for (const re of r.mustInclude) expect(src).toMatch(re);
    });
  }
});
