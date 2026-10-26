// 025 S001 — store_manage_marketing behaviour. Exercised through the real tool handler and its real input
// schema (defaults such as active=false and confirm=false are applied by parsing, as the MCP server does).
// Supabase is an in-memory recorder: every write is captured so tests can prove what was saved.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import tool from "@/lib/mcp/tools/store-manage-marketing";

const h = vi.hoisted(() => ({
  calls: [] as Array<{ table: string; method: string; args: unknown[] }>,
  reads: {} as Record<string, unknown[]>,
  readError: null as null | { message: string; code?: string },
  requireStaff: vi.fn(async (): Promise<any> => ({ ok: true, userId: "staff-1" })),
}));

vi.mock("@/lib/mcp/tools/_staff", () => ({
  STORE_ROLES: ["admin", "super_admin", "store_manager"],
  requireStaff: h.requireStaff,
  guardStaffError: (g: { code: string; error: string }) => ({
    isError: true,
    structuredContent: { error: { code: g.code, message: g.error } },
  }),
}));

vi.mock("@/lib/mcp/tools/_admin", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/mcp/tools/_admin")>();
  return {
    ...real,
    supabaseServiceRole: () => ({ from: (table: string) => chain(table) }),
  };
});

// A query builder that records every call. Terminal calls and awaiting resolve to a canned result.
function chain(table: string): any {
  let lastWrite: unknown = null;
  const c: any = {};
  for (const method of ["select", "eq", "in", "order", "limit", "gte", "lte", "update", "upsert", "insert"]) {
    c[method] = (...args: unknown[]) => {
      h.calls.push({ table, method, args });
      if (["update", "upsert", "insert"].includes(method)) lastWrite = args[0];
      return c;
    };
  }
  const result = (single: boolean) => {
    if (h.readError) return { data: null, error: h.readError };
    if (single) {
      const payload = (lastWrite ?? {}) as Record<string, unknown>;
      return { data: { id: payload.id ?? "row-1", ...payload }, error: null };
    }
    return { data: h.reads[table] ?? [], error: null };
  };
  c.single = async () => {
    h.calls.push({ table, method: "single", args: [] });
    return result(true);
  };
  c.maybeSingle = async () => {
    h.calls.push({ table, method: "maybeSingle", args: [] });
    return result(true);
  };
  c.then = (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) =>
    Promise.resolve(result(false)).then(resolve, reject);
  return c;
}

const writes = (table: string) => h.calls.filter((c) => c.table === table && ["update", "upsert", "insert"].includes(c.method));

// Parse the input through the tool's own schema, then call the handler. This mirrors the MCP server.
async function run(input: Record<string, unknown>) {
  const parsed = z.object((tool as any).inputSchema).parse(input);
  return (tool as any).handler(parsed, {} as any);
}

beforeEach(() => {
  h.calls.length = 0;
  h.reads = {};
  h.readError = null;
  h.requireStaff.mockResolvedValue({ ok: true, userId: "staff-1" });
});

const BANNER = {
  headline: "Ramadan kit week",
  starts_at: "2026-11-01T00:00:00+08:00",
  ends_at: "2026-11-08T00:00:00+08:00",
};

describe("025 S001 store_manage_marketing", () => {
  it("refuses a non-staff caller and writes nothing", async () => {
    h.requireStaff.mockResolvedValueOnce({ ok: false, code: "forbidden", error: "Staff only." });

    const result = await run({ action: "upsert_banner", banner: { ...BANNER, active: true }, confirm: true });

    expect(result.isError).toBe(true);
    expect(h.calls).toHaveLength(0);
  });

  it("saves an active banner INACTIVE when confirm is missing, and says why", async () => {
    const result = await run({ action: "upsert_banner", banner: { ...BANNER, active: true } });

    expect(writes("store_promo_banners")).toHaveLength(1);
    expect((writes("store_promo_banners")[0].args[0] as { active: boolean }).active).toBe(false);
    const saved = result.structuredContent.banner;
    expect(saved.banner.active).toBe(false);
    expect(saved.live).toBe(false);
    expect(saved.note).toMatch(/Saved inactive/);
  });

  it("goes live only when active=true AND confirm=true (negative control for the gate above)", async () => {
    const result = await run({ action: "upsert_banner", banner: { ...BANNER, active: true }, confirm: true });

    expect((writes("store_promo_banners")[0].args[0] as { active: boolean }).active).toBe(true);
    expect(result.structuredContent.banner.live).toBe(true);
    expect(result.structuredContent.banner.note).toBeNull();
  });

  it("refuses a banner whose end is not after its start, before any write", async () => {
    const result = await run({
      action: "upsert_banner",
      banner: { ...BANNER, starts_at: "2026-11-08T00:00:00+08:00", ends_at: "2026-11-01T00:00:00+08:00" },
    });

    expect(result.isError).toBe(true);
    expect(writes("store_promo_banners")).toHaveLength(0);
  });

  it("deactivate needs both kind and id and writes nothing without them", async () => {
    const noKind = await run({ action: "deactivate", id: "11111111-1111-4111-8111-111111111111" });
    const noId = await run({ action: "deactivate", kind: "banner" });

    expect(noKind.isError).toBe(true);
    expect(noKind.structuredContent.error.code).toBe("missing_target");
    expect(noId.isError).toBe(true);
    expect(h.calls.filter((c) => ["update", "upsert", "insert"].includes(c.method))).toHaveLength(0);
  });

  it("deactivate takes a banner offline with active=false, and a promo code back to draft", async () => {
    const id = "22222222-2222-4222-8222-222222222222";
    const banner = await run({ action: "deactivate", kind: "banner", id });
    expect(banner.structuredContent.deactivated.deactivated).toBe(true);
    expect(writes("store_promo_banners")[0].args[0]).toEqual({ active: false });

    h.calls.length = 0;
    await run({ action: "deactivate", kind: "promo_code", id });
    expect(writes("discount_codes")[0].args[0]).toEqual({ status: "draft" });
  });

  it("overview reports only what the database returned: empty tables give zeros, never invented numbers", async () => {
    const result = await run({ action: "overview" });

    expect(result.isError).toBeFalsy();
    expect(result.structuredContent.marketing_overview).toEqual({
      promo_codes: [],
      banners: [],
      bundles: [],
      volume_tiers: [],
      gift_offers: [],
      last_30_days: { paid_orders_live: 0, revenue_live_myr: 0, paid_orders_sandbox: 0 },
    });
  });

  it("overview counts only live paid orders in revenue and keeps sandbox orders out of revenue", async () => {
    h.reads.orders = [
      { total_cents: 12000, payment_mode: "live" },
      { total_cents: 5050, payment_mode: "live" },
      { total_cents: 9999, payment_mode: "sandbox" },
    ];

    const result = await run({ action: "overview" });

    expect(result.structuredContent.marketing_overview.last_30_days).toEqual({
      paid_orders_live: 2,
      revenue_live_myr: 170.5,
      paid_orders_sandbox: 1,
    });
  });

  it("overview returns an error, not zeros, when a read fails", async () => {
    h.readError = { message: "relation missing", code: "42P01" };

    const result = await run({ action: "overview" });

    expect(result.isError).toBe(true);
    expect(result.structuredContent?.marketing_overview).toBeUndefined();
  });
});
