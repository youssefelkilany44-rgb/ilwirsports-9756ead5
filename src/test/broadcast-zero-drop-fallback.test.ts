import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  broadcastDecision,
  selectBroadcastTier,
  type BroadcastAudienceTier,
} from "@/lib/session-broadcast";

const DAYTIME = new Date("2026-08-23T12:00:00Z"); // 20:00 KL — not quiet hours

describe("selectBroadcastTier — locality-bound ladder (fails closed)", () => {
  it("prefers city+sport when available (Tier 1)", () => {
    const r = selectBroadcastTier({ citySport: ["a", "b"], city: ["c"] });
    expect(r.tier).toBe("city_sport");
    expect(r.candidates).toEqual(["a", "b"]);
  });

  it("falls back to city-any-sport when no sport matches (Tier 2)", () => {
    const r = selectBroadcastTier({ citySport: [], city: ["c", "d"] });
    expect(r.tier).toBe("city");
    expect(r.candidates).toEqual(["c", "d"]);
  });

  it("REGRESSION: sends to NOBODY when no one shares the city", () => {
    // There used to be a Tier 3 that fell back to arbitrary platform members,
    // so a user in another state/country received a push claiming a session
    // had opened "near you". A broadcast must never claim proximity to
    // someone who is not nearby.
    const r = selectBroadcastTier({ citySport: [], city: [] });
    expect(r.tier).toBeNull();
    expect(r.candidates).toEqual([]);
  });

  it("never widens the audience beyond the city tiers it was given", () => {
    const r = selectBroadcastTier({ citySport: [], city: ["only-local"] });
    expect(r.candidates).toEqual(["only-local"]);
    expect(r.candidates).toHaveLength(1);
  });
});

describe("session-broadcast.server.ts — static audience guards", () => {
  const serverSrc = readFileSync(
    resolve(__dirname, "../lib/session-broadcast.server.ts"),
    "utf8",
  );

  it("no longer gates on is_verified for the broadcast audience", () => {
    expect(serverSrc).not.toMatch(/\.eq\(\s*["']is_verified["']/);
  });

  it("no longer hard-drops on missing city (no_city reason removed)", () => {
    expect(serverSrc).not.toContain('"no_city"');
    // The old `if (!city) return` early-exit must be gone.
    expect(serverSrc).not.toMatch(/if \(!city\) return/);
  });

  it("REGRESSION: never queries an unfiltered platform-wide profiles list", () => {
    expect(serverSrc).toContain("selectBroadcastTier");
    // The Tier-3 query was `.from("profiles").select("id").limit(CAP * 2)` with
    // no location predicate at all. It must not come back.
    expect(serverSrc).not.toMatch(
      /from\("profiles"\)\s*\.select\(\s*["']id["']\s*\)\s*\.limit\(/,
    );
    expect(serverSrc).not.toContain("globalIds");
  });

  it("still routes through the nearby category (per-user opt-out honoured)", () => {
    expect(serverSrc).toContain('category: "nearby"');
  });

  it("still keeps the tier gate + quiet hours as the outer guard", () => {
    expect(broadcastDecision("free", false, DAYTIME)).toBe("tier");
  });
});

describe("location.functions.ts — edge city headers wired", () => {
  const locSrc = readFileSync(resolve(__dirname, "../lib/location.functions.ts"), "utf8");

  it("reads cf-ipcity and x-vercel-ip-city edge headers", () => {
    expect(locSrc).toContain('"cf-ipcity"');
    expect(locSrc).toContain('"x-vercel-ip-city"');
  });

  it("exposes the silent edge-city backfill server fn", () => {
    expect(locSrc).toContain("autoBackfillCityFromEdgeFn");
    // Never overwrite a user-set city.
    expect(locSrc).toMatch(/already_set/);
  });
});

describe("region-context.tsx — boot-time backfill wiring", () => {
  const ctxSrc = readFileSync(resolve(__dirname, "../lib/region-context.tsx"), "utf8");

  it("fires the backfill once per session on boot (fire-and-forget)", () => {
    expect(ctxSrc).toContain("autoBackfillCityFromEdgeFn");
    expect(ctxSrc).toContain("backfillRan.current = true");
  });
});

describe("admin.functions.ts — venue check-in city backfill", () => {
  const adminSrc = readFileSync(resolve(__dirname, "../lib/admin.functions.ts"), "utf8");

  it("has backfillProfileCitiesFromVenues admin-gated and non-destructive", () => {
    expect(adminSrc).toContain("backfillProfileCitiesFromVenues");
    // Admin-gated
    expect(adminSrc).toMatch(/backfillProfileCitiesFromVenues[\s\S]{0,400}assertAdmin/);
    // Only empty-city profiles are touched.
    expect(adminSrc).toMatch(/or\("city\.is\.null,city\.eq\."\)/);
  });
});

describe("admin-user-engagement.functions.ts — smart profile nudges", () => {
  const engSrc = readFileSync(
    resolve(__dirname, "../lib/admin-user-engagement.functions.ts"),
    "utf8",
  );

  it("suggests a city nudge keyed off profiles.city", () => {
    expect(engSrc).toContain("Which turf do you play on?");
    expect(engSrc).toMatch(/avatar_url, city, created_at, onboarded/);
  });

  it("suggests sport picks keyed off user_sport_prefs", () => {
    expect(engSrc).toContain("Pick your sports (Futsal, Padel, Pickleball)");
    expect(engSrc).toContain("sportPrefsSet");
  });

  it("suggests avatar upload keyed off profiles.avatar_url", () => {
    expect(engSrc).toContain("Complete your Player Card");
  });
});
