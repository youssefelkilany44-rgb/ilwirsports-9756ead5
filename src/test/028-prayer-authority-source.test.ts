import { afterEach, describe, expect, it, vi } from "vitest";
import { composeCanonicalTimings } from "@/lib/prayer-canonical.server";

afterEach(() => vi.restoreAllMocks());

describe("prayer source and zone provenance", () => {
  it("identifies the official timetable and separately marks centroid zone selection as approximate", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      json: async () => ({ status: "OK!", prayerTime: [{
        date: "03-Nov-2026", fajr: "05:45", dhuhr: "13:02", asr: "16:15",
        maghrib: "19:02", isha: "20:15",
      }] }),
    } as Response);
    const result = await composeCanonicalTimings({ lat: 3.139, lng: 101.6869, at: "2026-11-03T10:30:00Z" });
    expect(result.authority).toMatchObject({ kind: "official", label: "JAKIM e-Solat", sublabel: "zone WLY01" });
    const zoneAssignment = (result as unknown as { zoneAssignment?: unknown }).zoneAssignment;
    expect(zoneAssignment).toMatchObject({ method: "nearest-centroid", zone: { code: "WLY01" } });
  });
});
