import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  broadcastDecision,
  selectBroadcastTier,
  type BroadcastAudienceTier,
} from "@/lib/session-broadcast";

const DAYTIME = new Date("2026-08-23T12:00:00Z"); // 20:00 KL — not quiet hours

describe("selectBroadcastTier — zero-drop fallback ladder", () => {
  it("prefers city+sport when available (Tier 1)", () => {
    const r = selectBroadcastTier({ citySport: ["a", "b"], city: ["c"], global: ["d"] });
    expect(r.tier).toBe("city_sport");
    expect(r.candidates).toEqual(["a", "b"]);
  });

  it("falls back to city-any-sport when no sport matches (Tier 2)", () => {
    const r = selectBroadcastTier({ citySport: [], city: ["c", "d"], global: ["e"] });
    expect(r.tier).toBe("city");
    expect(r.candidates).toEqual(["c", "d"]);
  });

  it("falls back to all platform athletes when the city is empty/unknown (Tier 3)", () => {
    const r = selectBroadcastTier({ citySport: [], city: [], global: ["e", "f"] });
    expect(r.tier).toBe("global");
    expect(r.candidates).toEqual(["e", "f"]);
  });

  it("returns an empty global list only when literally nobody exists (true no_audience)", () => {
    const r = selectBroadcastTier({ citySport: [], city: [], global: [] });
    expect(r.tier).toBe("global");
    expect(r.candidates).toEqual([]);
  });
});

describe("session-broadcast.server.ts — static zero-drop guards", () => {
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

  it("queries the global tier when both city tiers come back empty", () => {
    expect(serverSrc).toContain("selectBroadcastTier");
    expect(serverSrc).toMatch(/from\("profiles"\)[\s\S]*?\.limit\(BROADCAST_AUDIENCE_CAP \* 2\)/g);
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
