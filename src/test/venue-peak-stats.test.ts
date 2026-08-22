import { describe, it, expect } from "vitest";
import { computeVenuePeakStats, labelHour } from "@/lib/venue-peak-stats";

/**
 * The venue "Peak activity period" + "prayer-friendly" chips are LOCAL-time
 * concepts. Bucketing start_at (timestamptz) with the server's UTC getHours()
 * shifted every Malaysian venue's peak by +8h and compared prayer density
 * against the wrong hours. These tests pin KL-local bucketing.
 */

// 20:00 Asia/Kuala_Lumpur (UTC+8) == 12:00Z. If bucketed in UTC this would
// read as hour 12 (noon); KL-local it must read as hour 20.
const at = (isoUtc: string) => isoUtc;

describe("computeVenuePeakStats", () => {
  it("returns nulls below the 3-session minimum", () => {
    expect(computeVenuePeakStats([at("2026-08-01T12:00:00Z"), at("2026-08-02T12:00:00Z")])).toEqual({
      peakHour: null,
      peakHourLabel: null,
      prayerFriendly: null,
    });
  });

  it("buckets the peak by KL-local hour, not server UTC", () => {
    // Three 20:00 MYT sessions == 12:00Z. UTC bucketing would say peakHour 12.
    const out = computeVenuePeakStats([
      "2026-08-01T12:00:00Z",
      "2026-08-08T12:00:00Z",
      "2026-08-15T12:00:00Z",
    ]);
    expect(out.peakHour).toBe(20); // 8 PM MYT, not 12 noon
    expect(out.peakHourLabel).toBe(labelHour(20));
  });

  it("flags prayer-friendly when KL maghrib (18–20) is empty but around it is busy", () => {
    // 17:00 MYT (09:00Z) and 21:00 MYT (13:00Z) busy; nothing during 18–20 MYT.
    const out = computeVenuePeakStats([
      "2026-08-01T09:00:00Z",
      "2026-08-02T09:00:00Z",
      "2026-08-03T13:00:00Z",
      "2026-08-04T13:00:00Z",
    ]);
    expect(out.prayerFriendly).toBe(true);
  });

  it("does not flag prayer-friendly when maghrib/zuhr windows have play", () => {
    // 19:00 MYT (11:00Z) — squarely inside KL maghrib window.
    const out = computeVenuePeakStats([
      "2026-08-01T11:00:00Z",
      "2026-08-02T11:00:00Z",
      "2026-08-03T11:00:00Z",
    ]);
    expect(out.prayerFriendly).toBe(false);
  });

  it("ignores unparseable timestamps without throwing", () => {
    const out = computeVenuePeakStats([
      "not-a-date",
      "2026-08-01T12:00:00Z",
      "2026-08-02T12:00:00Z",
      "2026-08-03T12:00:00Z",
    ]);
    expect(out.peakHour).toBe(20);
  });
});
