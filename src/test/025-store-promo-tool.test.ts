// 025 S002 — store_manage_promo_code behaviour. Real handler + real input schema; Supabase is an in-memory
// recorder, so no promo code is ever created against a real database.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import tool from "@/lib/mcp/tools/store-manage-promo-code";

const h = vi.hoisted(() => ({
  calls: [] as Array<{ table: string; method: string; args: unknown[] }>,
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
  return { ...real, supabaseServiceRole: () => ({ from: (table: string) => chain(table) }) };
});

function chain(table: string): any {
  let lastWrite: unknown = null;
  const c: any = {};
  for (const method of ["select", "eq", "order", "limit", "update", "upsert", "insert"]) {
    c[method] = (...args: unknown[]) => {
      h.calls.push({ table, method, args });
      if (["update", "upsert", "insert"].includes(method)) lastWrite = args[0];
      return c;
    };
  }
  const single = async () => {
    h.calls.push({ table, method: "single", args: [] });
    const payload = (lastWrite ?? {}) as Record<string, unknown>;
    return { data: { id: payload.id ?? "code-1", ...payload }, error: null };
  };
  c.single = single;
  c.maybeSingle = single;
  c.then = (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) =>
    Promise.resolve({ data: [], error: null }).then(resolve, reject);
  return c;
}

const writesTo = (table: string) =>
  h.calls.filter((c) => c.table === table && ["update", "upsert", "insert"].includes(c.method));

async function run(input: Record<string, unknown>) {
  const parsed = z.object((tool as any).inputSchema).parse(input);
  return (tool as any).handler(parsed, {} as any);
}

beforeEach(() => {
  h.calls.length = 0;
  h.requireStaff.mockResolvedValue({ ok: true, userId: "staff-1" });
});

describe("025 S002 store_manage_promo_code", () => {
  it("refuses a non-staff caller and writes nothing", async () => {
    h.requireStaff.mockResolvedValueOnce({ ok: false, code: "forbidden", error: "Staff only." });

    const result = await run({ action: "upsert", code: "RAMADAN10", kind: "percent", value: 10 });

    expect(result.isError).toBe(true);
    expect(h.calls).toHaveLength(0);
  });

  it("a new code is saved as draft when no status is given", async () => {
    const result = await run({ action: "upsert", code: "ramadan10", kind: "percent", value: 10 });

    const row = writesTo("discount_codes")[0].args[0] as Record<string, unknown>;
    expect(row.status).toBe("draft");
    expect(row.code).toBe("RAMADAN10");
    expect(result.structuredContent.promo_code.live).toBe(false);
  });

  it("status=published WITHOUT confirm stays draft and says how to go live", async () => {
    const result = await run({ action: "upsert", code: "RAMADAN10", kind: "percent", value: 10, status: "published" });

    expect((writesTo("discount_codes")[0].args[0] as { status: string }).status).toBe("draft");
    expect(result.structuredContent.promo_code.live).toBe(false);
    expect(result.structuredContent.promo_code.next_step).toMatch(/confirm=true/);
  });

  it("status=published WITH confirm goes live (negative control for the gate above)", async () => {
    const result = await run({
      action: "upsert",
      code: "RAMADAN10",
      kind: "percent",
      value: 10,
      status: "published",
      confirm: true,
    });

    expect((writesTo("discount_codes")[0].args[0] as { status: string }).status).toBe("published");
    expect(result.structuredContent.promo_code.live).toBe(true);
  });

  it("refuses a percent value outside 1-100 before any write", async () => {
    for (const value of [0, 101, 150]) {
      const result = await run({ action: "upsert", code: "BIGOFF", kind: "percent", value });
      expect(result.isError, `value ${value}`).toBe(true);
      expect(result.structuredContent.error.code).toBe("bad_value");
    }
    expect(writesTo("discount_codes")).toHaveLength(0);
  });

  it("stores an amount code in sen, read from a MYR value", async () => {
    await run({ action: "upsert", code: "TENOFF", kind: "amount", value: 10 });

    const row = writesTo("discount_codes")[0].args[0] as { kind: string; value: number };
    expect(row.kind).toBe("amount");
    expect(row.value).toBe(1000);
  });

  it("pause sets an existing code back to draft", async () => {
    const id = "33333333-3333-4333-8333-333333333333";
    const result = await run({ action: "pause", id });

    expect(result.structuredContent.promo_code.paused).toBe(true);
    const update = writesTo("discount_codes")[0];
    expect(update.method).toBe("update");
    expect(update.args[0]).toEqual({ status: "draft" });
  });
});
