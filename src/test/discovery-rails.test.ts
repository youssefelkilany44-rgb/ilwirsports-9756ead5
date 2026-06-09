/**
 * Discovery rails — basic shape + branding invariants.
 *
 * Note: the server fn itself talks to supabaseAdmin and is exercised by
 * the route loaders. Here we lock in:
 *   1. Every rail key the DiscoveryRails component renders is part of the
 *      DiscoveryRailsPayload type, so a rename can never silently drop a
 *      rail from the UI.
 *   2. The ILWIR branded eyebrows requested in the Phase-5 brief are all
 *      present (DISCOVER MORE, TRENDING IN YOUR SPORT, AROUND THE WORLD,
 *      LIVE NOW, ILWIR INSIGHTS, POPULAR THIS WEEK, EXPLORE ANOTHER SPORT,
 *      CLUBS GROWING FAST, SPORTS NEAR YOU).
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { DiscoveryRailsPayload } from "@/lib/discovery-rails.functions";

const componentSrc = readFileSync(
  join(process.cwd(), "src/components/seo/DiscoveryRails.tsx"),
  "utf8",
);

describe("DiscoveryRails", () => {
  it("renders the full ILWIR branded eyebrow set", () => {
    const required = [
      "DISCOVER MORE",
      "TRENDING IN YOUR SPORT",
      "AROUND THE WORLD",
      "LIVE NOW",
      "ILWIR INSIGHTS",
      "POPULAR THIS WEEK",
      "EXPLORE ANOTHER SPORT",
      "CLUBS GROWING FAST",
      "SPORTS NEAR YOU",
    ];
    for (const r of required) {
      expect(componentSrc, `missing branded label: ${r}`).toContain(r);
    }
  });

  it("declares every rail referenced by the component on the payload type", () => {
    // Build a payload with every key so a TS rename of a key in
    // DiscoveryRailsPayload forces this file (and the component RAILS list)
    // to be updated in lockstep.
    const allKeys: Record<keyof DiscoveryRailsPayload, true> = {
      trendingSports: true,
      popularCountries: true,
      popularCities: true,
      trendingClubs: true,
      upcomingSessions: true,
      recentArticles: true,
      relatedSports: true,
      recentlyPublished: true,
      aroundTheWorld: true,
    };
    for (const key of Object.keys(allKeys)) {
      expect(componentSrc, `component does not reference rail: ${key}`).toContain(key);
    }
  });

  it("renders crawlable anchors, not button-like divs", () => {
    expect(componentSrc).toMatch(/<a\s+href=\{item\.href\}/);
  });
});
