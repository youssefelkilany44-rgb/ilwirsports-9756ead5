/**
 * 022 Phase C / M1 — admin_select masking and worship denial.
 *  - worship tables are denied by SUBSTRING (deen|dua|mosque|prayer|quran|salah|qibla|worship);
 *  - masked columns come back masked by PATTERN, on any table;
 *  - filters and order on a masked column are refused before any query runs;
 *  - JSON documents come back as "[json redacted]".
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  rows: [] as any[],
  queried: [] as string[],
  admin: true,
}));

vi.mock("@/lib/mcp/tools/_admin", () => ({
  requireAdmin: vi.fn(async () => (state.admin ? { ok: true, userId: "admin-1" } : { ok: false, code: "forbidden", error: "Forbidden" })),
  guardError: (g: any) => ({ isError: true, error: g }),
  jsonResult: (data: unknown, kind: string) => ({ ok: true, kind, text: JSON.stringify(data) }),
  errorResult: (message: string, code: string) => ({ ok: false, message, code }),
  supabaseServiceRole: () => ({
    from: (table: string) => {
      state.queried.push(table);
      const query: any = {
        select: () => query,
        eq: () => query,
        in: () => query,
        neq: () => query,
        gt: () => query,
        gte: () => query,
        lt: () => query,
        lte: () => query,
        like: () => query,
        ilike: () => query,
        limit: () => query,
        order: () => query,
        then: (resolve: any) => Promise.resolve({ data: state.rows, error: null }).then(resolve),
      };
      return query;
    },
  }),
}));

const { default: tool } = await import("@/lib/mcp/tools/admin-select");

function call(input: Record<string, unknown>) {
  return (tool as any).handler({ table: "profiles", columns: "*", filters: [], limit: 10, ...input }, { userId: "admin-1" });
}

beforeEach(() => {
  state.rows = [];
  state.queried = [];
  state.admin = true;
});

describe("worship tables are denied by substring", () => {
  it.each([
    "user_deen_settings",
    "duas",
    "dua_bookmarks",
    "mosque_cache",
    "nearest_mosque_cache",
    "prayer_context",
    "quran_cards",
    "salah_times",
    "qibla_points",
    "worship_logs",
  ])("denies %s", async (table) => {
    expect(await call({ table })).toMatchObject({ ok: false, code: "forbidden_table" });
    expect(state.queried).toEqual([]);
  });

  it.each([
    "dhikr_logs",
    "user_ZIKR_settings",
    "adhkar_progress",
    "azkar_bookmarks",
    "weekly_plans",
    "user_weekly_momentum",
    "barakah_settings",
    "BARAKAH_PREFERENCES",
    "barakah_fund_ledger",
    "BARAKAH_FUND_LEDGER",
  ])("denies historical private table token %s before querying", async (table) => {
    expect(await call({ table })).toMatchObject({ ok: false, code: "forbidden_table" });
    expect(state.queried).toEqual([]);
  });

  it("negative control: ordinary tables are still readable", async () => {
    state.rows = [{ id: "s1", title: "Futsal at RSX" }];
    const result: any = await call({ table: "sessions" });
    expect(result.ok).toBe(true);
    expect(state.queried).toEqual(["sessions"]);
  });
});

describe("masked columns are masked by pattern on any table", () => {
  it("masks profiles.payout_bank_account_encrypted", async () => {
    state.rows = [{ id: "u1", payout_bank_account_encrypted: "enc:9f2c" }];
    const rows = JSON.parse(((await call({ table: "profiles" })) as any).text).rows;
    expect(rows[0].payout_bank_account_encrypted).toBe("[redacted]");
  });

  it("masks orders.guest_token", async () => {
    state.rows = [{ id: "o1", guest_token: "tok_live_abcdef123456", total_cents: 5900 }];
    const result: any = await call({ table: "orders" });
    expect(result.text).not.toContain("tok_live_abcdef123456");
    expect(JSON.parse(result.text).rows[0]).toMatchObject({ guest_token: "[redacted]", total_cents: 5900 });
  });

  it("masks email_send_log.recipient_email to a recognisable shape", async () => {
    state.rows = [{ id: "e1", recipient_email: "tariq.ibrahim@example.com", template: "welcome" }];
    const result: any = await call({ table: "email_send_log" });
    expect(result.text).not.toContain("tariq.ibrahim@example.com");
    const row = JSON.parse(result.text).rows[0];
    expect(row.recipient_email).toContain("@example.com");
    expect(row.template).toBe("welcome");
  });

  it("redacts hash columns such as ip_hash and email_hash", async () => {
    state.rows = [{ id: "a1", ip_hash: "abc123", email_hash: "def456" }];
    const row = JSON.parse(((await call({ table: "auth_event_log" })) as any).text).rows[0];
    expect(row).toMatchObject({ ip_hash: "[redacted]", email_hash: "[redacted]" });
  });

  it("keeps null on a masked column as null", async () => {
    state.rows = [{ id: "u2", guest_token: null }];
    const row = JSON.parse(((await call({ table: "orders" })) as any).text).rows[0];
    expect(row.guest_token).toBeNull();
  });
});

describe("filter and order on a masked column are refused before any query", () => {
  it.each(["email", "phone", "payout_bank_account_encrypted", "guest_token", "recipient_email", "ip_hash"])(
    "refuses a filter on %s",
    async (column) => {
      const result: any = await call({
        table: "profiles",
        filters: [{ column, op: "eq", value: "x" }],
      });
      expect(result).toMatchObject({ ok: false, code: "masked_column_filter" });
      expect(state.queried).toEqual([]);
    },
  );

  it("refuses an ilike filter on a masked column", async () => {
    const result: any = await call({ filters: [{ column: "email", op: "ilike", value: "%a%" }] });
    expect(result).toMatchObject({ ok: false, code: "masked_column_filter" });
  });

  it("refuses order on a masked column", async () => {
    const result: any = await call({ table: "orders", order: { column: "guest_token", ascending: true } });
    expect(result).toMatchObject({ ok: false, code: "masked_column_order" });
    expect(state.queried).toEqual([]);
  });

  it("negative control: filter and order on an ordinary column still run", async () => {
    state.rows = [{ id: "o1", total_cents: 5900 }];
    const result: any = await call({
      table: "orders",
      filters: [{ column: "total_cents", op: "gt", value: 0 }],
      order: { column: "total_cents", ascending: false },
    });
    expect(result.ok).toBe(true);
    expect(state.queried).toEqual(["orders"]);
  });
});

describe("JSON documents are masked", () => {
  it("returns a JSON object as [json redacted]", async () => {
    state.rows = [{ id: "x1", metadata: { ip: "10.0.0.5", note: "private" } }];
    const row = JSON.parse(((await call({ table: "analytics_events" })) as any).text).rows[0];
    expect(row.metadata).toBe("[json redacted]");
  });

  it("returns a JSON array of objects as [json redacted]", async () => {
    state.rows = [{ id: "x2", items: [{ sku: "A" }] }];
    const row = JSON.parse(((await call({ table: "orders" })) as any).text).rows[0];
    expect(row.items).toBe("[json redacted]");
  });

  it("negative control: a text array of plain strings is returned as-is", async () => {
    state.rows = [{ id: "x3", tags: ["futsal", "5v5"] }];
    const row = JSON.parse(((await call({ table: "sessions" })) as any).text).rows[0];
    expect(row.tags).toEqual(["futsal", "5v5"]);
  });
});

describe("store_manager and non-admins stay refused", () => {
  it("refuses a non-admin before any query", async () => {
    state.admin = false;
    const result: any = await call({ table: "orders" });
    expect(result.error).toBeDefined();
    expect(state.queried).toEqual([]);
  });
});
