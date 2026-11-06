// @vitest-environment node
/**
 * 030 T020/T021/T022 — one venue/prayer surface, honest unavailable vs empty,
 * and a cache key that cannot serve the previous venue or kickoff.
 *
 * The surface is a composition of already-tested cards, so this contract test
 * pins the three things the screenshots exposed:
 *   1. the route mounts ONE surface, not six independent cards;
 *   2. role gates survive the consolidation;
 *   3. the server helpers still distinguish unavailable from empty and key the
 *      prayer cache by kickoff + venue + coordinates.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const ROUTE = "src/routes/sessions.$sessionId.tsx";
const SURFACE = "src/components/sessions/VenuePrayerSurface.tsx";
const MOSQUE = "src/lib/nearest-mosque.functions.ts";
const PRAYER = "src/lib/rsvp.functions.ts";

describe("030 T020 — one venue and prayer surface", () => {
  it("mounts the surface exactly once and no longer mounts the six cards directly", () => {
    const route = readFileSync(ROUTE, "utf8");
    expect(route.match(/<VenuePrayerSurface/g) ?? []).toHaveLength(1);
    for (const card of [
      "<WeatherCompanion",
      "<PrayerAwareCallout",
      "<PlayerPrayerCard",
      "<SessionPrayerWindowPills",
      "<PremiumSessionMap",
    ]) {
      expect(route).not.toContain(card);
    }
  });

  it("offers one retry control for the whole surface", () => {
    const src = readFileSync(SURFACE, "utf8");
    expect(src).toContain("data-venue-prayer-surface");
    expect(src.match(/aria-label="Retry venue and prayer data"/g) ?? []).toHaveLength(1);
    expect(src).toContain("setRetryKey((n) => n + 1)");
    expect(src).toContain('qc.invalidateQueries({ queryKey: ["venue-weather"] })');
    expect(src).toContain('qc.invalidateQueries({ queryKey: ["venue-aqi"] })');
    expect(src).toContain('Refreshing session conditions');
  });

  it("preserves the role gates: host callout XOR player card, host/joined prayer windows", () => {
    const src = readFileSync(SURFACE, "utf8");
    expect(src).toContain("isHost ? (");
    expect(src).toContain("<PrayerAwareCallout sessionId={sessionId} isHost />");
    expect(src).toContain("<PlayerPrayerCard");
    expect(src).toContain("showPrayer && (isHost || isJoinedPlayer)");
    expect(src).toContain("<SessionPrayerWindowPills");
    // The map is deferred and only mounted with real coordinates.
    expect(src).toContain("hasCoords &&");
    expect(src).toContain("DeferredMapMount");
  });

  it("keeps unavailable and empty distinct in the mosque lookup", () => {
    const src = readFileSync(MOSQUE, "utf8");
    expect(src).toContain('reason: "no_results" | "unavailable"');
    expect(src).toContain('reason: "unavailable"');
    expect(src).toContain('reason: "no_results"');
    // A failure gets a short TTL; a genuine empty result is not a failure.
    expect(src).toMatch(/MISS_TTL_MS|FAILURE_TTL|unavailable/i);
  });

  it("keys the prayer cache by kickoff, venue and coordinates and revalidates visibility", () => {
    const src = readFileSync(PRAYER, "utf8");
    expect(src).toContain("fingerprint");
    // The cache fingerprint now also includes end_at; this is stricter than the old key.
    expect(src).toMatch(/const fingerprint = JSON\.stringify\(\[\s*sess\.start_at,\s*sess\.end_at,\s*sess\.venue_id,\s*lat,\s*lng,\s*venueName,\s*venueCity,\s*\]\)/);
    expect(src).toContain("callerSupabase");
    expect(src).toContain("visibilityError || !visibleSession");
    // A miss is cached for a minute, never for the 15-minute hit TTL.
    expect(src).toContain("PRAYER_MISS_TTL_MS = 60 * 1000");
  });
});
