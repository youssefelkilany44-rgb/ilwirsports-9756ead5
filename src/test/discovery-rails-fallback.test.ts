/**
 * Discovery rails — resilience regression.
 *
 * supabaseAdmin is a lazy Proxy that throws on first .from() access when the
 * service-role env is unavailable (local dev, a misconfigured deploy). The DB
 * promise array used to be constructed OUTSIDE the try/catch, so that throw
 * bypassed the documented "rails are NEVER empty on a fresh DB" fallback and
 * 500'd every public page that mounts DiscoveryRails.
 *
 * The server fn itself needs a Start runtime context, so the contract is
 * locked here at two levels: the exported fallback builder (runtime), and the
 * placement of the DB promise inside the try (source guard).
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { aroundTheWorldFromArticles, buildFallbackPayload } from "@/lib/discovery-rails.functions";

const src = readFileSync(join(process.cwd(), "src/lib/discovery-rails.functions.ts"), "utf8");

describe("getDiscoveryRails resilience", () => {
  it("serves taxonomy rails and degrades DB rails to empty on the fallback path", () => {
    const p = buildFallbackPayload({});
    expect(p.trendingSports.length).toBeGreaterThan(0);
    expect(p.popularCities.length).toBeGreaterThan(0);
    // DB-backed rails must degrade to empty, never undefined. Country and
    // around-the-world rails join them: /country/{code} is content-gated and
    // /sports/{sport}/{country-code} is not a route, so a static fallback links
    // nothing rather than linking a 404.
    expect(p.popularCountries).toEqual([]);
    expect(p.aroundTheWorld).toEqual([]);
    expect(p.trendingClubs).toEqual([]);
    expect(p.upcomingSessions).toEqual([]);
    expect(p.recentArticles).toEqual([]);
  });

  it("keeps the fallback context-aware for a sport+country", () => {
    const p = buildFallbackPayload({ sport: "football", country: "MY" });
    expect(p.relatedSports.length).toBeGreaterThan(0);
    // The current sport is excluded from its own trending/related rails.
    expect(p.relatedSports.every((s) => s.href !== "/sports/football")).toBe(true);
  });

  it("links around-the-world only to sport-city hubs backed by a real article", () => {
    const links = aroundTheWorldFromArticles(
      [
        { sport_slug: "futsal", country_code: "AE", city: "Dubai", published_at: "2026-12-01" },
        { sport_slug: "futsal", country_code: "AE", city: "Abu Dhabi", published_at: "2026-11-20" },
        { sport_slug: "padel", country_code: "SG", city: "Singapore", published_at: "2026-11-25" },
        { sport_slug: "futsal", country_code: "MY", city: "Kuala Lumpur", published_at: "2026-12-02" },
        { sport_slug: null, country_code: "AE", city: "Sharjah", published_at: "2026-12-03" },
        { sport_slug: "tennis", country_code: "JP", city: null, published_at: "2026-12-01" },
      ],
      "MY",
    );
    // One hub per country, newest article wins, current country and
    // incomplete rows skipped, served /sports/{sport}/{city} shape only.
    expect(links).toEqual([
      { href: "/sports/futsal/dubai", label: "Futsal in Dubai" },
      { href: "/sports/padel/singapore", label: "Padel in Singapore" },
    ]);
  });

  it("constructs the DB promise inside the try so a client-construction failure still falls back", () => {
    // The throw must be reachable by the fallback catch, not escape at
    // promise-array construction time.
    const tryIdx = src.indexOf("try {");
    const firstFromIdx = src.indexOf('supabaseAdmin\n            .from("clubs")');
    expect(firstFromIdx, "clubs query moved").toBeGreaterThan(-1);
    expect(tryIdx, "try block removed").toBeGreaterThan(-1);
    expect(firstFromIdx).toBeGreaterThan(tryIdx);
  });
});
