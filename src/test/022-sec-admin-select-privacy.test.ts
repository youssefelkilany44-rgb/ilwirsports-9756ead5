/**
 * 022 / lane SEC / T043 — `admin_select` privacy (FR-036).
 *
 * `admin_select` reads any public table with the service role, bypassing RLS.
 * It denied a handful of credential tables but happily returned:
 *  - `prayer_logs` and `quran_cards` — worship practice, which the spec forbids
 *    collecting, let alone exposing through a generic row reader;
 *  - `profiles.email` / `profiles.phone` / bank columns in the clear.
 *
 * The rule now: worship tables are denied by name AND by prefix (so a new
 * `deen_*` table cannot leak by being forgotten), and contact/bank columns are
 * masked or redacted whatever the table.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  rows: [] as any[],
  lastTable: "",
  admin: true,
}));

vi.mock("@/lib/mcp/tools/_admin", () => ({
  requireAdmin: vi.fn(async () => (state.admin ? { ok: true, userId: "admin-1" } : { ok: false, code: "forbidden", message: "Forbidden" })),
  guardError: (g: any) => ({ error: g }),
  jsonResult: (data: unknown, kind: string) => ({ ok: true, kind, text: JSON.stringify(data) }),
  errorResult: (message: string, code: string) => ({ ok: false, message, code }),
  supabaseServiceRole: () => ({
    from: (table: string) => {
      state.lastTable = table;
      const query: any = {
        select: () => query,
        limit: () => query,
        order: () => query,
        then: (resolve: any) => Promise.resolve({ data: state.rows, error: null }).then(resolve),
      };
      return query;
    },
  }),
}));

const { default: tool } = await import("@/lib/mcp/tools/admin-select");

function call(table: string, columns = "*") {
  return (tool as any).handler({ table, columns, filters: [], limit: 10 }, { userId: "admin-1" });
}

beforeEach(() => {
  state.rows = [];
  state.lastTable = "";
  state.admin = true;
});

describe("worship tables are not inspectable", () => {
  it.each(["prayer_logs", "quran_cards", "deen_profiles", "prayer_context", "mosque_cache"])(
    "denies %s",
    async (table) => {
      const result = await call(table);
      expect(result).toMatchObject({ ok: false, code: "forbidden_table" });
      expect(state.lastTable).toBe("");
    },
  );

  it("still denies the credential tables it already denied", async () => {
    for (const table of ["app_secrets", "profiles_private", "hitpay_webhook_events"]) {
      expect(await call(table)).toMatchObject({ ok: false, code: "forbidden_table" });
    }
  });
});

describe("contact and bank columns never come back raw", () => {
  it("masks email and phone on profiles", async () => {
    state.rows = [{ id: "u1", full_name: "Tariq", email: "tariq.ibrahim@example.com", phone: "+60123456789" }];
    const result: any = await call("profiles");
    expect(result.ok).toBe(true);
    expect(result.text).not.toContain("tariq.ibrahim@example.com");
    expect(result.text).not.toContain("+60123456789");
    expect(result.text).toContain("Tariq");
    const rows = JSON.parse(result.text).rows;
    expect(rows[0].email).toContain("\u2022");
    expect(rows[0].phone).toContain("\u2022");
  });

  it("redacts bank fields", async () => {
    state.rows = [{ id: "u1", bank_name: "Maybank", bank_account: "1234567890", iban: "MY12" }];
    const result: any = await call("profiles");
    const rows = JSON.parse(result.text).rows;
    expect(rows[0].bank_account).toBe("[redacted]");
    expect(rows[0].iban).toBe("[redacted]");
    expect(rows[0].bank_name).toBe("[redacted]");
  });

  it("leaves an ordinary column alone", async () => {
    state.rows = [{ id: "s1", title: "Futsal at RSX", capacity: 10 }];
    const result: any = await call("sessions");
    const rows = JSON.parse(result.text).rows;
    expect(rows[0]).toMatchObject({ title: "Futsal at RSX", capacity: 10 });
  });

  it("masks a guest_email column on any table", async () => {
    state.rows = [{ id: "o1", guest_email: "buyer@example.com", total_cents: 5900 }];
    const result: any = await call("orders");
    expect(result.text).not.toContain("buyer@example.com");
    expect(JSON.parse(result.text).rows[0].total_cents).toBe(5900);
  });
});
