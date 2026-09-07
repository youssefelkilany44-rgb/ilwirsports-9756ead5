import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { venueSummarySentences } from "@/lib/venue-summary";
import { isSubstantialVenue } from "@/lib/seo-public.functions";

/**
 * MEASURED on the deployed site (build bd2b35f2d) with
 * scripts/adsense-content-audit.mjs, 2026-09-07. Visible text per URL, sampled
 * evenly across every section of sitemap.xml:
 *
 *   section        declared  sampled  median  min   max  thin(<800)
 *   pages              28       6      2537   395  2669      2
 *   clubs             105       6       977   941   984      0
 *   sessions            3       3      1062  1058  1062      0
 *   blog               17       6      2707  2360  3689      0
 *   sports            113       6      9787  9445  9792      0
 *   products            4       4       375   370   404      4
 *   venues             80       6       489   473   504      6
 *
 *   350 URLs submitted to Google; ~93 estimated thin.
 *
 * scripts/adsense-probe.mjs passes and always has: ads.txt, the loader, the
 * meta tag and a real slot id are all correct. It cannot fail for the reason
 * the application was rejected, because Google reviews whether the site is
 * finished and worth reading, not whether the tag is installed.
 *
 * These tests cover the two content defects fixed here. The products column is
 * the catalogue outage, fixed by migration 20260907040000.
 */

const venueRoute = readFileSync("src/routes/venues.$slug.tsx", "utf8");
const venueSitemap = readFileSync("src/routes/sitemap-venues[.]xml.ts", "utf8");
const markets = readFileSync("src/routes/markets.tsx", "utf8");

describe("a venue page renders the facts it already computed", () => {
  it("puts the factual summary in the BODY, not only in the meta description", () => {
    // venueSummaryParagraph fed <meta name="description"> and nothing else, so
    // the page a reader (and a crawler) sees was ~489 characters of chrome.
    expect(venueRoute).toContain("venueSummarySentences");
    expect(venueRoute).toContain('data-testid="venue-profile-summary"');
    expect(venueRoute).toContain('data-testid="venue-profile-address"');
  });

  it("says nothing when there is nothing true to say", () => {
    // The alternative to a thin page is not a padded page. Every sentence
    // traces to a column, and a missing value drops its sentence.
    expect(venueSummarySentences({ name: "" })).toEqual([]);
    expect(venueSummarySentences({ name: "Court X" })).toEqual([
      "Court X is a verified sports facility on ILWIR.",
    ]);
  });

  it("grows the page only with real values", () => {
    const full = venueSummarySentences({
      name: "Arena Sukan",
      city: "Kuala Lumpur",
      state: "WP",
      sports: ["Futsal", "Badminton"],
      address: "Jalan Sultan Ismail 12",
      sessionCount: 4,
    });
    expect(full.join(" ")).toContain("Kuala Lumpur");
    expect(full.join(" ")).toContain("Futsal");
    expect(full.join(" ")).toContain("4");
    // NEGATIVE CONTROL: the same venue with no sports and no sessions must not
    // gain those sentences from somewhere.
    const bare = venueSummarySentences({ name: "Arena Sukan", city: "Kuala Lumpur" });
    expect(bare.join(" ")).not.toMatch(/supports|session/i);
    expect(bare.length).toBeLessThan(full.length);
  });

  it("does not render an empty About block for a venue with no facts", () => {
    expect(venueRoute).toContain("{(summarySentences.length > 0 || venue.address) && (");
  });
});

describe("the sitemap and the page agree on what is worth indexing", () => {
  it("the sitemap uses the page's own index gate, not a second copy of it", () => {
    // They disagreed: the sitemap accepted address >= 8 chars OR coordinates,
    // while the page required address >= 10 AND coordinates, or a real session.
    // Result, measured: /venues/hgfhc-mp9lte66 serves noindex,follow and is
    // listed in sitemap-venues.xml.
    expect(venueSitemap).toContain("isSubstantialVenue");
    expect(venueSitemap).not.toMatch(/address\.trim\(\)\.length >= 8/);
    expect(venueRoute).toContain("isSubstantialVenue");
  });

  it("feeds the gate a real session count from venue_signals", () => {
    // Without it the gate only ever sees its address-and-coordinates half.
    expect(venueSitemap).toContain('.from("venue_signals")');
    // The column is `sessions_count`. `session_count` type-errors, and at
    // runtime a wrong name would just look like "these venues have no sessions".
    expect(venueSitemap).toContain("sessions_count");
    expect(venueSitemap).toContain("sessionCountByVenue");
  });

  it("the shared gate actually rejects a phantom and accepts a real venue", () => {
    expect(isSubstantialVenue({ address: null, lat: null, lng: null, sessionsCount: 0 })).toBe(false);
    expect(isSubstantialVenue({ address: "Jln Sultan 12", lat: 3.1, lng: 101.6 })).toBe(true);
    expect(isSubstantialVenue({ address: null, lat: null, lng: null, sessionsCount: 2 })).toBe(true);
    // A short address with no coordinates is not enough — this is the case the
    // sitemap's looser copy used to let through.
    expect(isSubstantialVenue({ address: "Court 1", lat: null, lng: null, sessionsCount: 0 })).toBe(false);
  });
});

describe("a submitted URL answers with a page, not a redirect", () => {
  it("/markets no longer rewrites itself into empty query parameters", () => {
    // `.default("")` made validateSearch return {q:"",sport:"",city:""} for a
    // bare /markets, which differs from the empty search the router was given,
    // so it rewrote the URL: measured 307 -> /markets?q=&sport=&city=. The
    // filtered page's canonical then points back at /markets.
    expect(markets).not.toMatch(/q: fallback\(z\.string\(\), ""\)\.default\(""\)/);
    expect(markets).toMatch(/q: fallback\(z\.string\(\), ""\)\.optional\(\)/);
    expect(markets).toMatch(/sport: fallback\(z\.string\(\), ""\)\.optional\(\)/);
    expect(markets).toMatch(/city: fallback\(z\.string\(\), ""\)\.optional\(\)/);
  });

  it("defaults moved to the point of use, so the component still gets strings", () => {
    expect(markets).toContain('const { q = "", sport = "", city = "" } = Route.useSearch();');
  });

  it("still noindexes a FILTERED markets view and canonicalises to the hub", () => {
    // NEGATIVE CONTROL for the change above: making the params optional must
    // not lose the filter-variant handling that was already correct.
    expect(markets).toContain("hasFilters");
    expect(markets).toMatch(/rel: "canonical", href: `\$\{APP_ORIGIN\}\/markets`/);
  });
});
