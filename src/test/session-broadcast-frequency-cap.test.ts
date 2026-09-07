import { describe, it, expect } from "vitest";
import {
  BROADCAST_RECIPIENT_DAY_CAP,
  applyBroadcastFrequencyCap,
} from "@/lib/session-broadcast";

const NOW = new Date("2026-09-07T12:00:00+08:00");
const HOUR = 60 * 60_000;

describe("applyBroadcastFrequencyCap — per-recipient 24h cap", () => {
  it("allows everyone with no recent history", () => {
    const { allowed, capped } = applyBroadcastFrequencyCap(["a", "b"], [], NOW);
    expect(allowed).toEqual(["a", "b"]);
    expect(capped).toEqual([]);
  });

  it(`holds back recipients at the ${BROADCAST_RECIPIENT_DAY_CAP}/day cap`, () => {
    const hits = [
      { userId: "a", sentAt: new Date(NOW.getTime() - 1 * HOUR) },
      { userId: "a", sentAt: new Date(NOW.getTime() - 2 * HOUR) },
      { userId: "a", sentAt: new Date(NOW.getTime() - 3 * HOUR) },
      { userId: "b", sentAt: new Date(NOW.getTime() - 1 * HOUR) },
    ];
    const { allowed, capped } = applyBroadcastFrequencyCap(["a", "b", "c"], hits, NOW);
    expect(allowed).toEqual(["b", "c"]);
    expect(capped).toEqual(["a"]);
  });

  it("ignores hits outside the rolling 24h window", () => {
    const hits = [
      { userId: "a", sentAt: new Date(NOW.getTime() - 25 * HOUR) },
      { userId: "a", sentAt: new Date(NOW.getTime() - 48 * HOUR) },
    ];
    const { allowed, capped } = applyBroadcastFrequencyCap(["a"], hits, NOW);
    expect(allowed).toEqual(["a"]);
    expect(capped).toEqual([]);
  });

  it("accepts string and numeric timestamps from the database", () => {
    const hits = [
      { userId: "a", sentAt: new Date(NOW.getTime() - 1 * HOUR).toISOString() },
      { userId: "a", sentAt: NOW.getTime() - 2 * HOUR },
      { userId: "a", sentAt: new Date(NOW.getTime() - 3 * HOUR) },
    ];
    const { capped } = applyBroadcastFrequencyCap(["a"], hits, NOW);
    expect(capped).toEqual(["a"]);
  });

  it("ignores unparseable and future timestamps (fail open)", () => {
    const hits = [
      { userId: "a", sentAt: "not-a-date" },
      { userId: "a", sentAt: new Date(NOW.getTime() + 1 * HOUR) },
    ];
    const { allowed, capped } = applyBroadcastFrequencyCap(["a"], hits, NOW);
    expect(allowed).toEqual(["a"]);
    expect(capped).toEqual([]);
  });

  it("preserves candidate order and respects a custom cap", () => {
    const hits = [{ userId: "b", sentAt: new Date(NOW.getTime() - 1 * HOUR) }];
    const { allowed, capped } = applyBroadcastFrequencyCap(["c", "b", "a"], hits, NOW, 1);
    expect(allowed).toEqual(["c", "a"]);
    expect(capped).toEqual(["b"]);
  });

  it("caps everyone when the cap is zero or negative", () => {
    const { allowed, capped } = applyBroadcastFrequencyCap(["a"], [], NOW, 0);
    expect(allowed).toEqual([]);
    expect(capped).toEqual(["a"]);
  });
});
