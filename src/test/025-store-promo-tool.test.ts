// Spec 037/025 — signed promo activation, safe draft edits and concurrency.
// All database calls are local recorders: no real promotion is activated.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import tool from "@/lib/mcp/tools/store-manage-promo-code";

const h = vi.hoisted(() => ({
  calls: [] as Array<{ table: string; method: string; args: unknown[] }>,
  stored: null as null | Record<string, any>,
  staffRole: "admin" as "admin" | "store_manager" | "forbidden",
  tokenValid: true,
  tokenRedeemed: true,
  staleWrite: false,
  auditFails: false,
  verifyArgs: null as any,
}));
vi.mock("@/lib/mcp/tools/_staff", () => ({
  STORE_ROLES: ["admin", "super_admin", "store_manager"],
  requireStaff: vi.fn(async (_ctx, roles: readonly string[]) => {
    if (h.staffRole === "forbidden" || (h.staffRole === "store_manager" && !roles.includes("store_manager"))) {
      return { ok: false, code: "forbidden", error: "Access denied" };
    }
    return { ok: true, userId: "actor-1", role: h.staffRole };
  }),
  guardStaffError: (g: any) => ({ isError: true, structuredContent: { error: { code: g.code, message: g.error } } }),
}));
vi.mock("@/lib/mcp/tools/_admin", () => ({
  supabaseServiceRole: () => ({ from: (table: string) => chain(table) }),
  jsonResult: (payload: unknown, key: string) => ({ structuredContent: { [key]: payload } }),
  errorResult: (message: string, code: string) => ({ isError: true, structuredContent: { error: { code, message } } }),
}));
vi.mock("@/lib/mcp/tools/_confirm-token", () => ({
  fingerprintConfirmState: (value: unknown) => JSON.stringify(value),
  issueConfirmToken: () => "signed-single-use-token",
  verifyConfirmToken: (args: unknown) => {
    h.verifyArgs = args;
    return h.tokenValid ? { ok: true, nonce: "n-1" } : { ok: false, code: "confirm_token_stale" };
  },
  redeemConfirmTokens: async () => h.tokenRedeemed ? { ok: true } : { ok: false, code: "confirm_token_used" },
}));

function chain(table: string): any {
  let action: string = "read";
  let pending: Record<string, any> | null = null;
  const filters: Record<string, unknown> = {};
  const q: any = {};
  const methods = ["select", "eq", "order", "limit", "update", "insert"];
  for (const method of methods) {
    q[method] = (...args: unknown[]) => {
      h.calls.push({ table, method, args });
      if (method === "eq") filters[String(args[0])] = args[1];
      if (method === "update" || method === "insert") {
        action = method;
        pending = args[0] as Record<string, any>;
      }
      return q;
    };
  }
  const resolve = async () => {
    if (table === "store_audit_log") {
      return h.auditFails
        ? { data: null, error: { code: "42501" } }
        : { data: { id: "audit-1", created_at: "2026-11-24T00:00:00Z" }, error: null };
    }
    if (table !== "discount_codes") return { data: null, error: { code: "42P01" } };
    if (action === "read") {
      const match = h.stored && (
        (filters.id !== undefined && filters.id === h.stored.id) ||
        (filters.code !== undefined && filters.code === h.stored.code));
      return { data: match ? { ...h.stored } : null, error: null };
    }
    if (h.staleWrite) return { data: null, error: null };
    const saved = {
      ...(h.stored ?? {}),
      ...(pending ?? {}),
      id: pending?.id ?? h.stored?.id ?? "code-1",
      updated_at: "2026-11-24T00:00:01Z",
    };
    h.stored = saved;
    return { data: saved, error: null };
  };
  q.maybeSingle = resolve;
  q.single = resolve;
  q.then = (f: (v: unknown) => unknown) => Promise.resolve({ data: h.stored ? [h.stored] : [], error: null }).then(f);
  return q;
}
function writesTo(table: string) {
  return h.calls.filter((c) => c.table === table && ["update", "insert"].includes(c.method));
}
async function run(input: Record<string, unknown>) {
  const parsed = z.object((tool as any).inputSchema).parse(input);
  return (tool as any).handler(parsed, {} as any);
}
const active = {
  id: "33333333-3333-4333-8333-333333333333",
  code: "RAMADAN10", status: "published", kind: "percent", value: 10,
  updated_at: "2026-11-23T22:00:00Z", max_uses: 50,
  min_subtotal_cents: 1000, starts_at: null, ends_at: null, notes: "Original",
};
beforeEach(() => {
  h.calls = [];
  h.stored = null;
  h.staffRole = "admin";
  h.tokenValid = true;
  h.tokenRedeemed = true;
  h.staleWrite = false;
  h.auditFails = false;
  h.verifyArgs = null;
});

describe("Spec037 signed remote promo operations", () => {
  it("rejects unauthenticated or non-staff calls before touching the database", async () => {
    h.staffRole = "forbidden";
    const result = await run({ action: "upsert", code: "RAMADAN10", kind: "percent", value: 10 });
    expect(result.isError).toBe(true);
    expect(h.calls).toHaveLength(0);
  });
  it("creates a draft through the existing discount-code table without live activation", async () => {
    const result = await run({ action: "upsert", code: "ramadan10", kind: "percent", value: 10 });
    expect(writesTo("discount_codes")).toHaveLength(1);
    expect(h.stored).toMatchObject({ code: "RAMADAN10", kind: "percent", value: 10, status: "draft" });
    expect(result.structuredContent.promo_code.live).toBe(false);
    expect(result.structuredContent.promo_code.audit.verified).toBe(true);
  });
  it("enforces no writes on published preview and mints an owner-scoped token", async () => {
    const result = await run({ action: "upsert", code: "RAMADAN10", kind: "percent", value: 10, status: "published" });
    expect(result.structuredContent.promo_code).toMatchObject({
      mode: "preview", confirmation_required: true, confirm_token: "signed-single-use-token",
    });
    expect(writesTo("discount_codes")).toHaveLength(0);
  });
  it("confirm=true without a signed token cannot publish a code", async () => {
    const result = await run({ action: "upsert", code: "RAMADAN10", kind: "percent", value: 10, status: "published", confirm: true });
    expect(result.structuredContent.error.code).toBe("confirm_token_required");
    expect(writesTo("discount_codes")).toHaveLength(0);
  });
  it("allows an authorized admin's signed, single-use activation with audit receipt", async () => {
    const result = await run({ action: "upsert", code: "RAMADAN10", kind: "percent", value: 10, status: "published", confirm: true, confirm_token: "signed-single-use-token" });
    expect(result.structuredContent.promo_code.live).toBe(true);
    expect(h.stored?.status).toBe("published");
    expect(result.structuredContent.promo_code.audit.receipt_id).toBe("audit-1");
    expect(h.verifyArgs.actorId).toBe("actor-1");
  });
  it("store_manager cannot publish even with confirm=true and token", async () => {
    h.staffRole = "store_manager";
    const result = await run({ action: "upsert", code: "RAMADAN10", kind: "percent", value: 10, status: "published", confirm: true, confirm_token: "signed-single-use-token" });
    expect(result.structuredContent.error.code).toBe("forbidden");
    expect(writesTo("discount_codes")).toHaveLength(0);
  });
  it("rejects stale and replayed approval tokens", async () => {
    h.tokenValid = false;
    const stale = await run({ action: "upsert", code: "RAMADAN10", kind: "percent", value: 10, status: "published", confirm: true, confirm_token: "signed-single-use-token" });
    expect(stale.structuredContent.error.code).toBe("confirm_token_stale");
    h.tokenValid = true;
    h.tokenRedeemed = false;
    const used = await run({ action: "upsert", code: "RAMADAN10", kind: "percent", value: 10, status: "published", confirm: true, confirm_token: "signed-single-use-token" });
    expect(used.structuredContent.error.code).toBe("confirm_token_used");
    expect(writesTo("discount_codes")).toHaveLength(0);
  });
  it("percent out of range is refused before any mutation", async () => {
    for (const value of [0, 101, 150]) {
      const result = await run({ action: "upsert", code: "BIGOFF", kind: "percent", value });
      expect(result.structuredContent.error.code).toBe("bad_value");
    }
    expect(writesTo("discount_codes")).toHaveLength(0);
  });
  it("MYR amount codes persist in cents, without changing quote math", async () => {
    await run({ action: "upsert", code: "TENOFF", kind: "amount", value: 10 });
    expect(h.stored).toMatchObject({ kind: "amount", value: 1000, status: "draft" });
  });
  it("cannot silently deactivate a published promo by editing without status", async () => {
    h.stored = { ...active };
    const result = await run({ action: "upsert", id: active.id, code: active.code, notes: "New copy" });
    expect(result.structuredContent.error.code).toBe("published_code_protected");
    expect(writesTo("discount_codes")).toHaveLength(0);
    expect(h.stored.status).toBe("published");
  });
  it("preserves existing price and cap on a published edit preview when fields omitted", async () => {
    h.stored = { ...active };
    const result = await run({ action: "upsert", id: active.id, code: active.code, status: "published", notes: "New copy" });
    const preview = result.structuredContent.promo_code;
    expect(preview.after).toMatchObject({ value: 10, max_uses: 50, min_subtotal_cents: 1000, status: "published", notes: "New copy" });
    expect(writesTo("discount_codes")).toHaveLength(0);
  });
  it("a pause requires preview before mutation", async () => {
    h.stored = { ...active };
    const result = await run({ action: "pause", id: active.id });
    expect(result.structuredContent.promo_code).toMatchObject({ mode: "preview", confirmation_required: true });
    expect(writesTo("discount_codes")).toHaveLength(0);
  });
  it("a confirmed pause changes status, using the exact optimistic snapshot and audit", async () => {
    h.stored = { ...active };
    const result = await run({ action: "pause", id: active.id, confirm: true, confirm_token: "signed-single-use-token" });
    expect(result.structuredContent.promo_code.paused).toBe(true);
    expect(h.stored?.status).toBe("draft");
    expect(h.calls).toContainEqual({ table: "discount_codes", method: "eq", args: ["updated_at", active.updated_at] });
    expect(result.structuredContent.promo_code.audit.verified).toBe(true);
  });
  it("rejects concurrent mutation and never reports a successful pause", async () => {
    h.stored = { ...active };
    h.staleWrite = true;
    const result = await run({ action: "pause", id: active.id, confirm: true, confirm_token: "signed-single-use-token" });
    expect(result.structuredContent.error.code).toBe("stale_preview");
  });
  it("refuses a new end date earlier than an existing start date", async () => {
    h.stored = { ...active, status: "draft", starts_at: "2026-12-10T08:00:00Z", ends_at: "2026-12-20T08:00:00Z" };
    const result = await run({
      action: "upsert", id: active.id, code: active.code,
      ends_at: "2026-12-01T08:00:00Z",
    });
    expect(result.structuredContent.error.code).toBe("bad_dates");
    expect(writesTo("discount_codes")).toHaveLength(0);
  });
  it("audit failure after a draft insert is explicitly reported, not hidden", async () => {
    h.auditFails = true;
    const result = await run({ action: "upsert", code: "QAERR", value: 5 });
    expect(result.structuredContent.promo_code.audit).toMatchObject({ verified: false, warning: "audit_failed_after_write" });
    expect(h.stored?.status).toBe("draft");
  });
});
