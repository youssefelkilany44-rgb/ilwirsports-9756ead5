import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Regression: SEO hub backends (getCitySeoData, getPublicClub,
 * getPublicTournament, getPublicProfileLite) used to construct their
 * supabaseAdmin queries with no try/catch — the admin client is a lazy
 * Proxy that throws AT CONSTRUCTION when the service key is missing, so a
 * missing-key env or DB hiccup 500'd every crawler-facing hub URL instead
 * of rendering an empty shell. Each handler must degrade (empty lists /
 * null) instead of throwing. These tests parse the server-function source
 * to confirm the guard without spinning up the Start runtime.
 */
const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const SRC = "src/lib/seo-public.functions.ts";

describe("SEO backends degrade instead of 500", () => {
  it("getCitySeoData returns a degraded empty-lists payload on failure", () => {
    const src = read(SRC);
    expect(src).toContain("degraded");
    expect(src).toMatch(/getCitySeoData[\s\S]{0,8000}catch[\s\S]{0,400}return degraded/);
  });

  it("getPublicClub degrades to null on failure", () => {
    const src = read(SRC);
    expect(src).toMatch(/getPublicClub[\s\S]{0,6000}degraded to null/);
  });

  it("getPublicTournament degrades to null on failure", () => {
    const src = read(SRC);
    expect(src).toMatch(/getPublicTournament[\s\S]{0,2000}degraded to null/);
  });

  it("getPublicProfileLite degrades to null on failure", () => {
    const src = read(SRC);
    expect(src).toMatch(/getPublicProfileLite[\s\S]{0,1500}degraded to null/);
  });

  // 2026-10-11: still never throws, but a failure now degrades to SEO_DEGRADED
  // (the PDP still mounts), not null (which rendered "Piece unavailable").
  // Behaviour is proven in pdp-seo-degraded-not-unavailable.test.tsx.
  it("product PDP loader degrades (never throws, never null-as-unavailable)", () => {
    const src = read("src/routes/_tabs.product.$slug.tsx");
    expect(src).toMatch(/seo loader degraded \(PDP still mounts\)/);
    expect(src).toMatch(/return\s+\{\s*seo:\s*SEO_DEGRADED,/);
  });

  it("blog article loader converts backend failure to a 404, not a 500", () => {
    const src = read("src/routes/blog.$slug.tsx");
    expect(src).toMatch(/article fetch failed → notFound/);
  });

  it("authors article list degrades to [] instead of throwing", () => {
    const src = read("src/routes/authors.$slug.tsx");
    expect(src).toMatch(/listAuthorArticles\] degraded to \[\]/);
  });
});
