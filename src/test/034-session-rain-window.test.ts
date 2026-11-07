import { describe, it, expect } from "vitest";
import { selectVenueRainWindow } from "@/lib/session-rain-window";

const hourly = {
  time: [
    "2026-11-08T12:00:00.000Z",
    "2026-11-08T13:00:00.000Z",
    "2026-11-08T14:00:00.000Z",
    "2026-11-08T15:00:00.000Z",
  ],
  precipitation_probability: [15, 65, 45, 30],
};
describe("034 weather copy must follow venue forecast windows", () => {
  it("indoor activity uses the prior hour, not play-time rainfall", () => {
    const info = selectVenueRainWindow(hourly, "2026-11-08T13:00:00.000Z", "2026-11-08T15:00:00.000Z", false);
    expect(info?.kind).toBe("arrival");
    expect(info?.peakHourlyPercent).toBe(65);
    expect(info?.firstSampleIso).toBe("2026-11-08T12:00:00.000Z");
  });
  it("outdoor activity uses the actual scheduled window", () => {
    const info = selectVenueRainWindow(hourly, "2026-11-08T14:00:00.000Z", "2026-11-08T15:00:00.000Z", true);
    expect(info?.kind).toBe("match");
    expect(info?.peakHourlyPercent).toBe(45);
  });
  it("does not fabricate a percentage when no valid samples exist", () => {
    expect(selectVenueRainWindow(null, hourly.time[0], null, true)).toBeNull();
    expect(selectVenueRainWindow(hourly, "2027-04-01T00:00:00.000Z", null, true)).toBeNull();
    expect(selectVenueRainWindow({ time: [hourly.time[0]!], precipitation_probability: [125] }, hourly.time[0], null, true)).toBeNull();
  });
});
