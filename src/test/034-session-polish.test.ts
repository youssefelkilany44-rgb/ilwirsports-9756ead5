import { describe, expect, it } from "vitest";
import { scopeMySessionHistory } from "@/lib/sessions-mine-history";
import { validWindDirection, windCardinal } from "@/lib/wind-direction";
import { deriveMineList } from "@/lib/sessions-list-derive";

const t = Date.parse("2026-11-08T07:00:00Z");
const current = { id: "live-hosted", start_at: "2026-11-08T06:00:00Z" };
const old = { id: "old-completed", start_at: "2026-01-01T00:00:00Z" };

describe("Spec 034: My Sessions keeps live games while history entitlement fails", () => {
  it("returns zero historical entries when tier lookup is unavailable (negative control)", () => {
    const scoped = scopeMySessionHistory({ completed: [old], archived: [old], historyAvailable: false, hasFullHistory: true, now: t, historyDays: 30 });
    expect(scoped).toEqual({ completedScoped: [], archivedScoped: [], historyTruncated: false });
    const grouped = { active: [current], hosting: [current], completed: scoped.completedScoped, archived: scoped.archivedScoped };
    expect(deriveMineList(grouped, { subTab: "active", now: t }).map((s: any) => s.id)).toEqual(["live-hosted"]);
    expect(deriveMineList(grouped, { subTab: "hosting", now: t }).map((s: any) => s.id)).toEqual(["live-hosted"]);
    expect(deriveMineList(grouped, { subTab: "history", now: t })).toHaveLength(0);
  });
  it("keeps the 30-day cap when tier resolves as free", () => {
    const recent = { id: "recent", start_at: "2026-11-07T00:00:00Z" };
    const scoped = scopeMySessionHistory({ completed: [old, recent], archived: [old], historyAvailable: true, hasFullHistory: false, now: t, historyDays: 30 });
    expect(scoped.completedScoped).toEqual([recent]);
    expect(scoped.archivedScoped).toEqual([]);
    expect(scoped.historyTruncated).toBe(true);
  });
  it("full tier gets all historical entries only when entitlement succeeds", () => {
    const scoped = scopeMySessionHistory({ completed: [old], archived: [], historyAvailable: true, hasFullHistory: true, now: t, historyDays: 30 });
    expect(scoped.completedScoped).toEqual([old]);
  });
});

describe("Spec 034: Open-Meteo wind direction is validated, never invented", () => {
  it.each([[-1], [361], [Infinity], [NaN], [null], [undefined], ["SE"]])("rejects invalid provider heading %s", (v) => {
    expect(validWindDirection(v)).toBeNull();
  });
  it.each([[0, "N"], [22.4, "N"], [22.5, "NE"], [45, "NE"], [90, "E"], [135, "SE"], [180, "S"], [225, "SW"], [270, "W"], [315, "NW"], [360, "N"]])("%s degrees from %s", (deg, label) => {
    expect(windCardinal(deg)).toBe(label);
  });
  it("missing wind direction renders no fabricated compass label", () => {
    expect(windCardinal(Number.NaN)).toBe("—");
  });
});
