import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  composeCanonicalTimings,
  clearPinnedPrayerTimings,
} from "@/lib/prayer-canonical.server";

const AT = "2026-12-12T12:00:00+08:00";
const LAT = 3.193;
const LNG = 101.717;

const aladhanCalc = {
  data: {
    timings: { Fajr: "05:45", Dhuhr: "13:07", Asr: "16:31", Maghrib: "19:05", Isha: "20:20" },
    meta: { timezone: "Asia/Kuala_Lumpur" },
  },
};

function jsonResponse(body: unknown): Response {
  return {
    ok: true,
    status: 200,
    json: async () => body,
    text: async () => JSON.stringify(body),
  } as unknown as Response;
}

beforeEach(() => clearPinnedPrayerTimings());
afterEach(() => vi.unstubAllGlobals());

describe("prayer answer is pinned per venue and day", () => {
  it("serves the first successful answer to every later load without asking again", async () => {
    const fetchSpy = vi.fn(async () => jsonResponse(aladhanCalc));
    vi.stubGlobal("fetch", fetchSpy);

    const first = await composeCanonicalTimings({ lat: LAT, lng: LNG, at: AT });
    expect(first.timings?.Isha).toBe("20:20");
    const callsAfterFirst = fetchSpy.mock.calls.length;
    expect(callsAfterFirst).toBeGreaterThan(0);

    const second = await composeCanonicalTimings({ lat: LAT, lng: LNG, at: AT });
    expect(second.timings?.Isha).toBe("20:20");
    expect(fetchSpy.mock.calls.length).toBe(callsAfterFirst);
  });

  it("never pins a failure: a later successful resolution still wins", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("everything down");
      }),
    );
    const failed = await composeCanonicalTimings({ lat: LAT, lng: LNG, at: AT }).catch(() => null);
    expect(failed === null || !failed.timings).toBe(true);

    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse(aladhanCalc)));
    const recovered = await composeCanonicalTimings({ lat: LAT, lng: LNG, at: AT });
    expect(recovered.timings?.Isha).toBe("20:20");
  });
});
