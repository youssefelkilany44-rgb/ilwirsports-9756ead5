/**
 * 022 Phase C / C1 — generic admin_insert / admin_update / admin_delete are
 * deny-by-default. Only an allowlisted table accepts a raw write, every
 * sensitive table is refused by name or pattern, and every call needs a
 * `reason` of at least 8 characters.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  writes: [] as Array<{ op: string; table: string; payload: unknown }>,
}));

vi.mock("@/lib/mcp/tools/_admin", () => ({
  requireAdmin: vi.fn(async () => ({ ok: true, userId: "admin-1" })),
  guardError: (g: any) => ({ isError: true, error: g }),
  jsonResult: (data: unknown, kind: string) => ({ ok: true, kind, text: JSON.stringify(data) }),
  errorResult: (message: string, code: string) => ({ isError: true, message, code }),
  supabaseServiceRole: () => ({
    from: (table: string) => ({
      insert: (payload: unknown) => {
        if (table !== "store_audit_log") state.writes.push({ op: "insert", table, payload });
        const rows = Array.isArray(payload) ? payload : [payload];
        return Object.assign(Promise.resolve({ data: rows, error: null }), {
          select: () => Promise.resolve({ data: rows, error: null }),
        });
      },
      update: (payload: unknown) => {
        if (table !== "store_audit_log") state.writes.push({ op: "update", table, payload });
        const chain: any = {
          eq: () => chain,
          in: () => chain,
          select: () => Promise.resolve({ data: [{ id: "x" }], error: null }),
        };
        return chain;
      },
      delete: () => {
        if (table !== "store_audit_log") state.writes.push({ op: "delete", table, payload: null });
        const chain: any = {
          eq: () => chain,
          in: () => chain,
          select: () => Promise.resolve({ data: [{ id: "x" }], error: null }),
        };
        return chain;
      },
      select: () => {
        const chain: any = {
          eq: () => chain,
          in: () => chain,
          then: (resolve: any) => Promise.resolve({ count: 0, error: null }).then(resolve),
        };
        return chain;
      },
    }),
  }),
}));

const insertTool = (await import("@/lib/mcp/tools/admin-insert")).default as any;
const updateTool = (await import("@/lib/mcp/tools/admin-update")).default as any;
const deleteTool = (await import("@/lib/mcp/tools/admin-delete")).default as any;

const GOOD_REASON = "QA cleanup of venue duplicates";
const FILTERS = [{ column: "id", op: "eq", value: "1" }];

beforeEach(() => {
  state.writes = [];
});

describe("admin_insert deny-by-default allowlist", () => {
  it.each([
    "user_roles",
    "admin_audit_log",
    "mcp_tool_calls",
    "auth_event_log",
    "attendance_audit_log",
    "store_audit_log",
    "payment_audit_logs",
    "account_classifications",
    "user_suspensions",
    "organizer_payouts",
    "payments",
    "orders",
    "refund_requests",
    "memberships",
    "membership_tiers",
    "hitpay_webhook_events",
    "club_delete_audit",
    "some_future_table_log",
    "notifications",
    "profiles",
    "club_members",
  ])("refuses %s (table_not_writable or an existing guard code) and writes nothing", async (table) => {
    const res = await insertTool.handler(
      { table, rows: [{ a: 1 }], reason: GOOD_REASON, returning: "*", dry_run: false },
      {},
    );
    expect(res.isError).toBe(true);
    expect(["table_not_writable", "store_catalog_guard_required", "session_guard_required"]).toContain(res.code);
    expect(state.writes).toHaveLength(0);
  });

  it("refuses a sessions write with the existing session guard code", async () => {
    const res = await insertTool.handler(
      { table: "sessions", rows: [{ title: "x" }], reason: GOOD_REASON, returning: "*", dry_run: false },
      {},
    );
    expect(res).toMatchObject({ isError: true, code: "session_guard_required" });
    expect(state.writes).toHaveLength(0);
  });

  it("refuses a store catalog write with the existing store guard code", async () => {
    const res = await insertTool.handler(
      { table: "products", rows: [{ title: "x" }], reason: GOOD_REASON, returning: "*", dry_run: false },
      {},
    );
    expect(res).toMatchObject({ isError: true, code: "store_catalog_guard_required" });
  });

  it("negative control: allowlisted venues insert with a valid reason is written", async () => {
    const res = await insertTool.handler(
      { table: "venues", rows: [{ name: "Court A" }], reason: GOOD_REASON, returning: "*", dry_run: false },
      {},
    );
    expect(res.isError).toBeUndefined();
    expect(state.writes).toEqual([{ op: "insert", table: "venues", payload: [{ name: "Court A" }] }]);
  });

  it("requires a reason of at least 8 characters before writing", async () => {
    const res = await insertTool.handler(
      { table: "venues", rows: [{ name: "Court A" }], reason: "short  ", returning: "*", dry_run: false },
      {},
    );
    expect(res).toMatchObject({ isError: true, code: "reason_required" });
    expect(state.writes).toHaveLength(0);
  });
});

describe("admin_update and admin_delete share the allowlist and reason rule", () => {
  it.each(["user_roles", "payments", "club_delete_audit", "membership_tiers"])(
    "update refuses %s",
    async (table) => {
      const res = await updateTool.handler(
        { table, patch: { x: 1 }, filters: FILTERS, reason: GOOD_REASON, max_rows: 10, dry_run: false, returning: "*" },
        {},
      );
      expect(res).toMatchObject({ isError: true, code: "table_not_writable" });
      expect(state.writes).toHaveLength(0);
    },
  );

  it.each(["user_roles", "payments", "club_delete_audit", "membership_tiers"])(
    "delete refuses %s",
    async (table) => {
      const res = await deleteTool.handler(
        { table, filters: FILTERS, reason: GOOD_REASON, max_rows: 10, dry_run: false, confirm: true, returning: "id" },
        {},
      );
      expect(res).toMatchObject({ isError: true, code: "table_not_writable" });
      expect(state.writes).toHaveLength(0);
    },
  );

  it("update requires reason >= 8 chars even on an allowlisted table", async () => {
    const res = await updateTool.handler(
      { table: "venues", patch: { x: 1 }, filters: FILTERS, reason: "short", max_rows: 10, dry_run: false, returning: "*" },
      {},
    );
    expect(res).toMatchObject({ isError: true, code: "reason_required" });
    expect(state.writes).toHaveLength(0);
  });

  it("delete requires reason >= 8 chars even on an allowlisted table", async () => {
    const res = await deleteTool.handler(
      { table: "venues", filters: FILTERS, reason: "", max_rows: 10, dry_run: false, confirm: true, returning: "id" },
      {},
    );
    expect(res).toMatchObject({ isError: true, code: "reason_required" });
    expect(state.writes).toHaveLength(0);
  });

  it("negative control: allowlisted venues update with a valid reason is written", async () => {
    const res = await updateTool.handler(
      { table: "venues", patch: { name: "Court B" }, filters: FILTERS, reason: GOOD_REASON, max_rows: 10, dry_run: false, returning: "*" },
      {},
    );
    expect(res.isError).toBeUndefined();
    expect(state.writes.map((w) => w.op)).toContain("update");
  });
});

describe("schema requires reason on all three tools", () => {
  it.each([insertTool, updateTool, deleteTool])("%# declares a reason field", (tool) => {
    expect(Object.keys(tool.inputSchema)).toContain("reason");
  });
});
