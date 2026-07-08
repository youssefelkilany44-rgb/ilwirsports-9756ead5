import { describe, it, expect } from "vitest";
import { to12h, tzShortName, zonedWallToUtcMs } from "@/lib/prayer-next";

/**
 * These tests lock in how PlayerPrayerCard renders prayer times when the
 * server returns a venue IANA timezone (VenuePrayerContext.tz). The card
 * pairs to12h(time) with tzShortName(tz) — so we assert:
 *
 *  1. Wall-clock formatting is stable across DST boundaries (the string
 *     "17:00" always renders "5:00 PM" regardless of tz offset).
 *  2. tzShortName follows DST for zones that observe it (BST vs GMT,
 *     PDT vs PST).
 *  3. Missing / malformed times degrade honestly rather than crashing.
 *  4. zonedWallToUtcMs stays DST-correct so upstream "minutes before
 *     kickoff" math never drifts by an hour during transitions.
 */

describe("prayer render — timezone + DST edges", () => {
  it("to12h is DST-invariant (only formats the wall-clock string)", () => {
    // Same input string, whether the venue is currently in DST or not.
    expect(to12h("17:00")).toBe("5:00 PM");
    expect(to12h("05:30")).toBe("5:30 AM");
    expect(to12h("00:00")).toBe("12:00 AM");
    expect(to12h("12:00")).toBe("12:00 PM");
  });

  it("tzShortName reflects DST for zones that observe it", () => {
    const july = new Date(Date.UTC(2025, 6, 15, 12, 0, 0));
    const january = new Date(Date.UTC(2025, 0, 15, 12, 0, 0));
    // London: BST in July, GMT in January.
    expect(tzShortName("Europe/London", july)).not.toBe(
      tzShortName("Europe/London", january),
    );
    // Los Angeles: PDT vs PST.
    expect(tzShortName("America/Los_Angeles", july)).not.toBe(
      tzShortName("America/Los_Angeles", january),
    );
    // Fixed-offset zone (Malaysia): never changes.
    expect(tzShortName("Asia/Kuala_Lumpur", july)).toBe(
      tzShortName("Asia/Kuala_Lumpur", january),
    );
  });

  it("handles missing / malformed prayer times without throwing", () => {
    expect(to12h(null)).toBe("—");
    expect(to12h(undefined)).toBe("—");
    expect(to12h("")).toBe("—");
    // Unparseable strings are returned unchanged (never "NaN:NaN AM").
    expect(to12h("not-a-time")).toBe("not-a-time");
    // Invalid tz returns empty string, not a thrown error.
    expect(tzShortName("Not/A_Zone")).toBe("");
    expect(tzShortName(null)).toBe("");
  });

  it("zonedWallToUtcMs stays DST-correct across the spring-forward gap", () => {
    // London springs forward on 30 Mar 2025 at 01:00 UTC (01:00 → 02:00 local).
    // "18:00" in Europe/London on 29 Mar (GMT) is 18:00 UTC.
    const beforeDst = zonedWallToUtcMs(
      Date.UTC(2025, 2, 29, 12, 0, 0),
      18,
      0,
      "Europe/London",
    );
    // "18:00" in Europe/London on 31 Mar (BST) is 17:00 UTC.
    const afterDst = zonedWallToUtcMs(
      Date.UTC(2025, 2, 31, 12, 0, 0),
      18,
      0,
      "Europe/London",
    );
    expect(new Date(beforeDst).toISOString()).toBe("2025-03-29T18:00:00.000Z");
    expect(new Date(afterDst).toISOString()).toBe("2025-03-31T17:00:00.000Z");
    // Gap between the two 18:00 wall-clocks is exactly 47h (not 48), which
    // is the DST invariant the "minutes before kickoff" math depends on.
    expect(afterDst - beforeDst).toBe(47 * 60 * 60 * 1000);
  });

  it("zonedWallToUtcMs falls back to local time when tz is null", () => {
    const ref = Date.UTC(2025, 5, 1, 12, 0, 0);
    const out = zonedWallToUtcMs(ref, 18, 30, null);
    // Fallback uses the runtime's local tz — just assert we got a valid,
    // same-day (in some tz) timestamp, not NaN.
    expect(Number.isFinite(out)).toBe(true);
    expect(Math.abs(out - ref)).toBeLessThan(24 * 60 * 60 * 1000);
  });
});
