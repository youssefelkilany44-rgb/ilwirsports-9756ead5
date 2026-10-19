// 021 T031 / FR-017 — the KPI server functions return a typed KpiResult, so the state is decided where the data is read.
// The callers pass that result through and do not re-wrap a bare payload.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { kpiServerResult } from "@/lib/admin-kpi-state";

const ROOT = join(__dirname, "..", "..");
const read = (p: string) => readFileSync(join(ROOT, p), "utf8");

describe("021 T031 · kpiServerResult", () => {
  it("an absent payload is the named empty state, stamped with the read time", () => {
    expect(kpiServerResult(null, "2026-10-19T00:00:00.000Z")).toEqual({
      state: "empty",
      value: null,
      message: null,
      asOf: "2026-10-19T00:00:00.000Z",
    });
  });

  it("a present payload is ok with its value", () => {
    expect(kpiServerResult({ n: 3 }, "2026-10-19T00:00:00.000Z")).toEqual({
      state: "ok",
      value: { n: 3 },
      message: null,
      asOf: "2026-10-19T00:00:00.000Z",
    });
  });

  it("the stamp defaults to an ISO time", () => {
    const stamp = kpiServerResult(1).asOf;
    expect(stamp).toBeTruthy();
    expect(new Date(stamp as string).toISOString()).toBe(stamp);
  });
});

describe("021 T031 · the KPI server functions return the typed result", () => {
  it("getMissionControlTelemetry returns the metrics as a KpiResult, empty when there are none", () => {
    const src = read("src/lib/admin-analytics.functions.ts");
    expect(src).toContain('import { kpiServerResult } from "@/lib/admin-kpi-state";');
    expect(src).toContain("return kpiServerResult(metrics.length > 0 ? metrics : null);");
  });

  it("getAdminAnalytics returns its payload as a KpiResult", () => {
    const src = read("src/lib/admin.functions.ts");
    expect(src).toContain('import { kpiServerResult } from "@/lib/admin-kpi-state";');
    const start = src.indexOf("export const getAdminAnalytics");
    const end = src.indexOf("export const getRecentActivity");
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    expect(src.slice(start, end)).toContain("return kpiServerResult({");
  });
});

describe("021 T031 · the callers pass the server's typed result through", () => {
  it("admin.index does not re-wrap the server result as if it were a bare payload", () => {
    expect(read("src/routes/admin.index.tsx")).not.toContain("kpiFromPayload(await fn())");
  });

  it("MissionControlTelemetry does not re-wrap the server result as if it were a bare payload", () => {
    expect(read("src/components/admin/MissionControlTelemetry.tsx")).not.toContain("kpiFromPayload(metrics");
  });
});
