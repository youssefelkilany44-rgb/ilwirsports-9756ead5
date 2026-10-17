// 021 T024 / FR-008 — the radius edge cases that break naive implementations.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { summariseRadiusRecovery } from "@/lib/sessions.functions";

const ROOT = join(__dirname, "..", "..");
const SRC = readFileSync(join(ROOT, "src/lib/sessions.functions.ts"), "utf8");

describe("021 T024 radius races and edges", () => {
  it("a first page entirely outside the radius yields an exact beyond count", () => {
    const page = [{ distance_km: 120 }, { distance_km: 300 }, { distance_km: null }];
    expect(summariseRadiusRecovery(page, 50, false)).toEqual({ beyondCount: 2, complete: true });
  });

  it("unknown coordinates never become 'inside' or 'beyond' evidence", () => {
    expect(summariseRadiusRecovery([{ distance_km: null }, { distance_km: null }], 50, false))
      .toEqual({ beyondCount: 0, complete: true });
  });

  it("equal-time rows cannot make the summary lie: truncation always wins", () => {
    // A full page (row count === limit) is truncated even when every row is outside.
    expect(summariseRadiusRecovery([{ distance_km: 60 }, { distance_km: 60 }], 50, true))
      .toEqual({ beyondCount: null, complete: false });
  });

  it("the cursor is only issued for a full page, so a delayed page cannot skip rows", () => {
    expect(SRC).toContain("const truncated = !!(rows && rows.length === data.limit);");
    expect(SRC).toMatch(/nextCursor = truncated \? rows!\[rows!\.length - 1\]\.start_at : null/);
  });

  it("the error envelope is explicit and carries no fabricated count", () => {
    expect(SRC).toContain('return { items: [], nextCursor: null, error: "SERVICE_FAILED", fallback: true };');
  });

  it("a distance-free request cannot re-apply the radius filter", () => {
    expect(SRC).toContain("const distanceApplied = data.lat != null && data.lng != null && !data.ignore_radius;");
    expect(SRC).toMatch(/distanceApplied\s*\n?\s*\?\s*items\.filter/);
  });

  it("the query key includes the distance-free flag, so the cache cannot serve a radius page", () => {
    const route = readFileSync(join(ROOT, "src/routes/_tabs.sessions.tsx"), "utf8");
    expect(route).toContain("radiusKm, ignoreRadius, lat: geo.lat");
  });
});
