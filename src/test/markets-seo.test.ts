/**
 * Build-time guarantees for the global `/markets` discovery hub:
 *  - emits a valid `CollectionPage` JSON-LD block with canonical URL
 *  - is registered in the sitemap.xml static entries
 *  - canonical + og:url point at the production origin
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Route } from "@/routes/markets";
import { APP_ORIGIN, APP_BRAND } from "@/lib/routes";
import { COUNTRIES } from "@/lib/locales";

function callHead(loaderData: { hasFilters: boolean } | undefined = { hasFilters: false }) {
  return (Route.options as any).head({
    params: {},
    loaderData,
    match: {} as any,
  });
}

const head = callHead();

describe("/markets head metadata", () => {
  it("has a canonical link on the production origin", () => {
    const canonical = (head.links ?? []).find((l: any) => l.rel === "canonical");
    expect(canonical?.href).toBe(`${APP_ORIGIN}/markets`);
  });

  it("has og:url pointing at /markets", () => {
    const ogUrl = (head.meta ?? []).find((m: any) => m.property === "og:url");
    expect(ogUrl?.content).toBe(`${APP_ORIGIN}/markets`);
  });
});

describe("/markets CollectionPage JSON-LD", () => {
  const jsonLd = (head.scripts ?? []).find((s: any) => s.type === "application/ld+json");
  const parsed = jsonLd ? JSON.parse(jsonLd.children) : null;

  it("is present and well-formed", () => {
    expect(parsed).toBeTruthy();
    expect(parsed["@context"]).toBe("https://schema.org");
    expect(parsed["@type"]).toBe("CollectionPage");
  });

  it("has canonical url + isPartOf brand", () => {
    expect(parsed.url).toBe(`${APP_ORIGIN}/markets`);
    expect(parsed.isPartOf?.name).toBe(APP_BRAND);
    expect(parsed.isPartOf?.url).toBe(APP_ORIGIN);
  });

  it("lists every supported country as a hasPart Place", () => {
    expect(Array.isArray(parsed.hasPart)).toBe(true);
    expect(parsed.hasPart).toHaveLength(COUNTRIES.length);
    for (const p of parsed.hasPart) {
      expect(p["@type"]).toBe("Place");
      expect(p.address?.["@type"]).toBe("PostalAddress");
      expect(p.address?.addressCountry).toMatch(/^[A-Z]{2}$/);
    }
  });
});

describe("/markets is in sitemap.xml", () => {
  it("appears as a STATIC_PAGE_ENTRIES path", () => {
    // Static entries moved from src/routes/sitemap[.]xml.ts to
    // src/lib/sitemap-shared.ts in the wave2-release split; the old
    // assertion read the index file and was skipped instead of repointed.
    const src = readFileSync(resolve(process.cwd(), "src/lib/sitemap-shared.ts"), "utf8");
    expect(src).toMatch(/path:\s*["']\/markets["']/);
  });
});

describe("/markets filtered variants are noindex with stable canonical", () => {
  it("emits robots noindex,follow when hasFilters is true", () => {
    const filtered = callHead({ hasFilters: true });
    const robots = (filtered.meta ?? []).find((m: any) => m.name === "robots");
    expect(robots?.content).toBe("noindex,follow");
  });

  it("does NOT emit robots noindex on the unfiltered hub", () => {
    const unfiltered = callHead({ hasFilters: false });
    const robots = (unfiltered.meta ?? []).find((m: any) => m.name === "robots");
    expect(robots).toBeUndefined();
  });

  it("canonical points at the unfiltered hub even when filters are active", () => {
    const filtered = callHead({ hasFilters: true });
    const canonical = (filtered.links ?? []).find((l: any) => l.rel === "canonical");
    expect(canonical?.href).toBe(`${APP_ORIGIN}/markets`);
    // Canonical never carries q/sport/city query params.
    expect(canonical?.href).not.toMatch(/[?&](q|sport|city)=/);
  });
});
