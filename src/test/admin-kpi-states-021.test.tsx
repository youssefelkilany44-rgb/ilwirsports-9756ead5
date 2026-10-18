// 021 T031 / FR-017 — the admin KPI result is typed and never a false zero. The state rules are proven on
// their own; the route is source-checked to render each state and to have dropped the silent null fallback.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { kpiFromFailure, kpiFromPayload } from "@/lib/admin-kpi-state";

const ROOT = join(__dirname, "..", "..");
const ROUTE = readFileSync(join(ROOT, "src/routes/admin.index.tsx"), "utf8");

describe("021 T031 typed KPI states", () => {
  it("a missing payload is empty, never an ok result with zero values", () => {
    expect(kpiFromPayload(null)).toEqual({ state: "empty", value: null, message: null });
    expect(kpiFromPayload(undefined)).toEqual({ state: "empty", value: null, message: null });
  });

  it("a present payload is ok and keeps its value", () => {
    const payload = { total_users: 0, sessions_7d: 0 };
    expect(kpiFromPayload(payload)).toEqual({ state: "ok", value: payload, message: null });
  });

  it("an expired session is auth_lapse, with no value shown", () => {
    expect(kpiFromFailure(new Error("401"), { authLapsed: true, online: true })).toEqual({
      state: "auth_lapse",
      value: null,
      message: null,
    });
  });

  it("no connectivity is offline, so stale figures are not presented as current", () => {
    expect(kpiFromFailure(new TypeError("fetch failed"), { authLapsed: false, online: false }).state).toBe("offline");
  });

  it("a server failure is error and keeps its message", () => {
    const result = kpiFromFailure(new Error("analytics query timed out"), { authLapsed: false, online: true });
    expect(result.state).toBe("error");
    expect(result.message).toBe("analytics query timed out");
    expect(result.value).toBeNull();
  });

  it("an error without a message still gets a visible message, never a blank state", () => {
    expect(kpiFromFailure(undefined, { authLapsed: false, online: true }).message).toBe(
      "Analytics could not be loaded.",
    );
  });

  it("the route renders each typed state and no longer falls back to a silent null", () => {
    for (const state of ["auth_lapse", "offline", "error", "empty", "ok"]) {
      expect(ROUTE, state).toContain(`kpi?.state === "${state}"`);
    }
    expect(ROUTE).toContain("No analytics recorded yet.");
    expect(ROUTE).toContain('to="/login"');
    expect(ROUTE).not.toContain('withLoggedAuthFallback("admin-analytics"');
  });
});
