import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { propertyTotals, readGscMetricRows, gscPacificDay, latestObservedGscDate } from "@/lib/gsc-snapshot-aggregation";

describe("Spec036 R36 — genuine Google site-wide performance", () => {
  it("accepts official empty result with omitted rows but not a failed payload", () => {
    expect(readGscMetricRows({ responseAggregationType: "byProperty" }, "property")).toEqual([]);
    expect(propertyTotals([])).toEqual({ clicks: 0, impressions: 0, ctr: 0, position: 0 });
    expect(readGscMetricRows(null, "property")).toBeNull();
    expect(readGscMetricRows({ rows: "nonsense" }, "property")).toBeNull();
    expect(readGscMetricRows({ rows: [{ impressions: 12 }] }, "property")).toBeNull();
  });
  it("keeps exact GSC property metrics; CTR is clicks divided by impressions", () => {
    const parsed = readGscMetricRows({ rows: [{
      clicks: 21, impressions: 500, ctr: 0.042, position: 11.4,
    }] }, "property");
    expect(parsed).not.toBeNull();
    expect(propertyTotals(parsed!)).toEqual({
      clicks: 21, impressions: 500, ctr: 0.042, position: 11.4,
    });
  });
  it("refuses a page-level result that pretends to be property totals", () => {
    expect(readGscMetricRows({ rows: [{
      keys: ["https://ilwirsports.app/blog"], clicks: 2, impressions: 20,
      ctr: 0.1, position: 12,
    }] }, "property")).toBeNull();
    expect(readGscMetricRows({ rows: Array.from({ length: 2 }, () => ({
      clicks: 0, impressions: 0, ctr: 0, position: 0,
    })) }, "property")).toBeNull();
  });
  it("parses real site page dimensions and refuses URLs outside our property", () => {
    const values = { rows: [
      { keys: ["https://ilwirsports.app/blog"], clicks: 10, impressions: 100, ctr: 0.1, position: 4 },
      { keys: ["https://ilwirsports.app/sessions"], clicks: 1, impressions: 900, ctr: 1/900, position: 24 },
    ] };
    expect(readGscMetricRows(values, "page")).toHaveLength(2);
    expect(readGscMetricRows({ rows: [{ ...values.rows[0], keys: ["https://other.example/blog"] }] }, "page")).toBeNull();
    expect(readGscMetricRows({ rows: [{ ...values.rows[0], ctr: 1.3 }] }, "page")).toBeNull();
    expect(readGscMetricRows({ rows: [{ ...values.rows[0], impressions: -1 }] }, "page")).toBeNull();
  });
  it("daily job fetches separate exact property totals and capped page breakdown; never averages unweighted pages", () => {
    const source = readFileSync(resolve(process.cwd(), "src/routes/api/public/hooks/gsc-snapshot.ts"), "utf8");
    expect(source).toContain('queryGsc(start, end, "property")');
    expect(source).toContain('queryGsc(start, end, "page")');
    expect(source).toContain('aggregationType: "byProperty"');
    expect(source).toContain('propertyTotals(propertyRows)');
    expect(source).toContain('page_breakdown_may_be_limited');
    expect(source).not.toContain('totals.ctr / rows.length');
    expect(source).not.toContain('totals.position / rows.length');
    expect(source).toContain('reason: "gsc-aggregates-inconsistent"');
  });
});

describe("Spec036 R67 — finalized GSC snapshot freshness", () => {
  const metric = (date: string, impressions: number) => ({
    keys: [date], clicks: Math.min(impressions, 1), impressions,
    ctr: impressions ? Math.min(impressions, 1) / impressions : 0,
    position: impressions ? 8 : 0,
  });
  it("honors Pacific date including DST and a Malaysia/UTC date boundary", () => {
    expect(gscPacificDay(new Date("2026-11-13T05:00:00Z"), 0)).toBe("2026-11-12");
    expect(gscPacificDay(new Date("2026-11-13T20:00:00Z"), 1)).toBe("2026-11-12");
    expect(gscPacificDay(new Date("2026-03-08T10:30:00Z"), 1)).toBe("2026-03-07");
  });
  it("finds newest observed FINAL date, not the day with most clicks", () => {
    const rows = readGscMetricRows({ rows: [
      metric("2026-11-08", 123), metric("2026-11-10", 21),
      metric("2026-11-11", 0), metric("2026-11-09", 8),
    ] }, "date");
    expect(rows).not.toBeNull();
    expect(latestObservedGscDate(rows!, "2026-11-12")).toBe("2026-11-10");
    expect(latestObservedGscDate(rows!, "2026-11-09")).toBe("2026-11-09");
    expect(latestObservedGscDate([], "2026-11-13")).toBeNull();
  });
  it("rejects malformed, impossible, and non-date Search Analytics rows", () => {
    for (const date of ["2026-02-30", "2026-13-01", "2026-11", "https://ilwirsports.app"]) {
      expect(readGscMetricRows({ rows: [metric(date, 20)] }, "date")).toBeNull();
    }
    expect(readGscMetricRows({ rows: [metric("2026-11-10", 0)] }, "date")).toHaveLength(1);
  });
  it("queries an observed finalized date before writing and never stores a synthetic missing day", () => {
    const source = readFileSync(resolve(process.cwd(), "src/routes/api/public/hooks/gsc-snapshot.ts"), "utf8");
    expect(source).toContain('queryGsc(gscPacificDay(now, 10), newestAllowed, "date")');
    expect(source).toContain('latestObservedGscDate(dateRows, newestAllowed)');
    expect(source).toContain('dataState: "final"');
    expect(source).toContain('reason: "gsc-no-finalized-traffic-day"');
    expect(source.indexOf('reason: "gsc-no-finalized-traffic-day"'))
      .toBeLessThan(source.indexOf('.upsert('));
    expect(source).not.toContain("Date.now() - 86400000");
  });
});
