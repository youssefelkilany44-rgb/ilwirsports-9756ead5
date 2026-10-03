// @vitest-environment happy-dom
/**
 * 015 T053 [FR-G05] — admin attendance-anomaly list.
 *
 * Covers: the list renders each anomaly (kind/severity/user/session/details);
 * a non-admin is refused with safe copy (never raw DB text); the resolve action
 * calls the server fn with the anomaly id. Server-fn source is asserted to
 * re-check has_role('admin') behind auth middleware, and the migration is
 * asserted to deny anon/authenticated reads.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import React from "react";

vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));

const listFn = vi.fn();
const resolveFn = vi.fn();
vi.mock("@/lib/attendance-anomalies.functions", () => ({
  ANOMALY_KINDS: ["shared_device", "impossible_travel", "outside_window", "repeated_rejects"],
  listAttendanceAnomalies: (...a: any[]) => listFn(...a),
  resolveAttendanceAnomaly: (...a: any[]) => resolveFn(...a),
}));

import { Route } from "@/routes/admin.attendance-anomalies";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");

function mount() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const Component = (Route.options as any).component as React.ComponentType;
  expect(Component).toBeTruthy();
  render(
    <QueryClientProvider client={qc}>
      <Component />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  listFn.mockReset();
  resolveFn.mockReset();
  resolveFn.mockResolvedValue({ ok: true, id: "a1" });
  listFn.mockResolvedValue({
    kinds: ["shared_device", "impossible_travel", "outside_window", "repeated_rejects"],
    items: [
      {
        id: "a1",
        kind: "impossible_travel",
        severity: 3,
        user_id: "u1",
        session_id: "s1",
        device_hash: null,
        details: { distance_m: 100000, gap_seconds: 900 },
        created_at: "2026-10-03T09:00:00Z",
        resolved_at: null,
        player: { display_name: "Ali", avatar_url: null },
        session: { title: "KL session", start_at: "2026-10-03T08:00:00Z" },
      },
    ],
  });
});

afterEach(() => cleanup());

describe("T053 admin anomaly list", () => {
  it("renders kind, severity, player, session and details", async () => {
    mount();
    const row = await screen.findByTestId("anomaly-row");
    const text = row.textContent ?? "";
    expect(text).toContain("Impossible travel");
    expect(text).toContain("S3");
    expect(text).toContain("Ali");
    expect(text).toContain("KL session");
    expect(text).toContain("distance_m");
  });

  it("refuses a non-admin with safe copy, never raw DB text", async () => {
    listFn.mockRejectedValue(new Error("Forbidden: admin role required"));
    mount();
    const alert = await screen.findByTestId("anomaly-error");
    expect(alert.textContent ?? "").toContain("Forbidden: admin role required");
    expect(alert.textContent ?? "").not.toMatch(/permission denied for table/i);
  });

  it("resolve action calls the server fn with the anomaly id", async () => {
    mount();
    const btn = await screen.findByTestId("anomaly-resolve");
    (btn as HTMLButtonElement).click();
    await waitFor(() => expect(resolveFn).toHaveBeenCalledWith({ data: { id: "a1" } }));
  });
});

describe("T053 server-fn + migration guards", () => {
  it("the server fn re-checks admin behind auth middleware before touching data", () => {
    const src = read("src/lib/attendance-anomalies.functions.ts");
    expect(src).toContain("requireSupabaseAuth");
    // One admin authority: the server fn delegates to the shared staff guard
    // instead of carrying its own has_role copy (which could drift).
    expect(src).toContain("@/lib/staff-guard.server");
    expect(src).not.toContain('rpc("has_role"');
    // …and BOTH handlers call it before touching any data.
    const guardCalls = src.match(/await assertAdmin\(supabase, userId\)/g) ?? [];
    expect(guardCalls.length).toBe(2);
    expect(src.indexOf("await assertAdmin(supabase, userId)")).toBeLessThan(
      src.indexOf('.from("attendance_anomalies")'),
    );
    // The resolve write goes through the service-role client, never the caller's.
    expect(src).toContain("supabaseAdmin");
  });

  it("the shared staff guard fails closed for a non-admin", () => {
    const guard = read("src/lib/staff-guard.server.ts");
    expect(guard).toContain("throw new StaffAccessError()");
    expect(guard).toMatch(/export async function assertAdmin/);
  });

  it("the migration denies anon reads and keeps authenticated reads admin-only", () => {
    const sql = read("supabase/migrations/20261003107000_attendance_anomaly_cron.sql");
    expect(sql).toContain("REVOKE ALL ON public.attendance_anomalies FROM PUBLIC, anon");
    expect(sql).toContain("has_role(auth.uid(), 'admin'::public.app_role)");
    expect(sql).toContain("REVOKE INSERT, UPDATE, DELETE ON public.attendance_anomalies FROM authenticated");
  });
});
