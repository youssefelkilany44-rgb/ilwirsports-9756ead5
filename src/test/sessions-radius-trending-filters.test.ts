// Regression coverage for the 23 Dec 2026 mobile health check on /sessions:
//   1. choosing a 5 km radius must not auto-widen back to sessions 9 km away;
//   2. the list virtualizer must measure against the window's scroll margin so
//      switching to TRENDING (a remount) still paints its session card.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

import { deriveNearbyList } from "@/lib/sessions-list-derive";

const FILTERS = {
  skill: "any",
  gender: "any",
  visibility: "any",
  barakah: false,
  liveOnly: false,
  sortMode: "soonest",
} as const;

function row(over: Record<string, unknown> = {}): Record<string, any> {
  return {
    id: "s1",
    title: "Session",
    start_at: "2026-12-23T13:00:00.000Z",
    end_at: "2026-12-23T15:00:00.000Z",
    joined_count: 0,
    capacity: 21,
    distance_km: 9,
    visibility: "public",
    gender: "any",
    min_skill: null,
    prayer_break: false,
    status: "upcoming",
    ...over,
  };
}

describe("sessions radius filter", () => {
  it("drops a 9 km session when the visitor chose 5 km", () => {
    const rows = [
      row({ id: "outside", distance_km: 9 }),
      row({ id: "inside", distance_km: 3 }),
      row({ id: "unknown", distance_km: null }),
    ];
    const out = deriveNearbyList(
      rows,
      { ...FILTERS, radiusKm: 5 },
      { sortMode: "soonest", subTab: "nearby", isMineTab: false },
    );
    expect(out.map((s: any) => s.id)).toEqual(["inside", "unknown"]);
  });

  it("keeps outside rows only when show-all-distances is active", () => {
    const rows = [row({ id: "outside", distance_km: 9 })];
    const out = deriveNearbyList(
      rows,
      { ...FILTERS, radiusKm: 5 },
      { sortMode: "soonest", subTab: "trending", isMineTab: false, ignoreRadius: true },
    );
    expect(out.map((s: any) => s.id)).toEqual(["outside"]);
  });

  it("applies the radius guard on the trending tab too", () => {
    const rows = [row({ id: "outside", distance_km: 9 }), row({ id: "inside", distance_km: 2 })];
    const out = deriveNearbyList(
      rows,
      { ...FILTERS, radiusKm: 5 },
      { sortMode: "soonest", subTab: "trending", isMineTab: false },
    );
    expect(out.map((s: any) => s.id)).toEqual(["inside"]);
  });
});

describe("sessions route guards", () => {
  const route = readFileSync("src/routes/_tabs.sessions.tsx", "utf8");

  it("auto-widen cannot override a radius the visitor chose", () => {
    expect(route).toContain("radiusChosenRef");
    expect(route).toMatch(/if \(radiusChosenRef\.current\) return;/);
    expect(route).toMatch(/radiusKm !== DEFAULT_FILTERS\.radiusKm/);
    expect(route).toContain("const handleFilterChange");
    expect(route).toContain("onChange={handleFilterChange}");
  });

  it("virtualizes the sessions list against the window with its scroll margin", () => {
    expect(route).toContain("useWindowVirtualizer");
    expect(route).not.toContain("getScrollElement");
    expect(route).toContain("scrollMargin: parentRef.current?.offsetTop ?? 0");
    expect(route).toContain("translateY(${vi.start - scrollMargin}px)");
  });
});
