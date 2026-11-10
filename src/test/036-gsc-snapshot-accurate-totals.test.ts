import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { propertyTotals, readGscMetricRows } from "@/lib/gsc-snapshot-aggregation";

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
