import { beforeEach, describe, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({ allowed: true, writes: 0, auditReads: 0, prior: null as null | Record<string, unknown>, variants: [] as Record<string, unknown>[],
  row: { id: "00000000-0000-4000-8000-000000000010", title: "Before", status: "draft" }, rpc: vi.fn() }));
vi.mock("@/lib/staff-guard.server", () => {
  class StaffAccessError extends Error {}
  return { StaffAccessError, STORE_WRITE_ROLES: ["admin", "store_manager"], assertStaff: vi.fn(async () => {
    if (!state.allowed) throw new StaffAccessError(); return ["store_manager"];
  }) };
});
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {
  from: (table: string) => {
    const query = { order: async () => ({ data: state.variants, error: null }), select: () => query, eq: () => query,
      maybeSingle: async () => {
        if (table === "store_audit_log") { state.auditReads++; return { data: state.prior, error: null }; }
        return { data: { ...state.row }, error: null };
      } };
    return query;
  },
  rpc: (...args: unknown[]) => state.rpc(...args),
} }));
import * as authority from "@/lib/store/product-authority.server";
const context = { userId: "00000000-0000-4000-8000-000000000001", supabase: {} as never };
const input = { productId: state.row.id, tool: "store_update_product_draft" as const, patch: { title: "After" } };
beforeEach(() => {
  state.allowed = true; state.writes = 0; state.prior = null; state.variants = []; state.row.title = "Before"; state.rpc.mockReset();
  state.rpc.mockImplementation(async () => { state.writes++; return { data: { changed: true, audit_id: "audit-one" }, error: null }; });
});
describe("021 T008 real product authority preview/confirm", () => {
  it("preview checks current staff but never invokes mutation RPC", async () => {
    const preview = await authority.previewMutation(input, context);
    expect(preview.diff).toEqual({ title: { before: "Before", after: "After" } });
    expect(preview.diffHash).toMatch(/^[a-f0-9]{64}$/);
    expect(state.writes).toBe(0);
  });
  it("confirm delegates write and audit to one RPC with verified actor and snapshot", async () => {
    const preview = await authority.previewMutation(input, context);
    const result = await authority.confirmMutation({ ...input, diffHash: preview.diffHash }, context);
    expect(result).toEqual({ mode: "applied", changed: true, audit_id: "audit-one" });
    expect(state.rpc).toHaveBeenCalledOnce();
    expect(state.rpc.mock.calls[0][1]).toMatchObject({ p_actor: context.userId, p_before: state.row, p_patch: input.patch });
  });
  it("revoked staff is refused before privileged reread or RPC", async () => {
    const preview = await authority.previewMutation(input, context);
    state.allowed = false;
    await expect(authority.confirmMutation({ ...input, diffHash: preview.diffHash }, context)).rejects.toThrow(/Staff access required/);
    expect(state.writes).toBe(0);
  });
  it("replays exact original product payload but rejects changed payload under the same key", async () => {
    const before = { ...state.row };
    const preview = await authority.previewMutation(input, context);
    state.row.title = "After";
    state.prior = { id: "audit-one", actor: context.userId, entity_id: input.productId, action: "mcp."+input.tool, entity:"products", before, omni_product_request:input.patch };
    expect(await authority.confirmMutation({ ...input, diffHash: preview.diffHash }, context)).toEqual({ mode: "applied", changed: false, audit_id: "audit-one" });
    await expect(authority.confirmMutation({ ...input, patch: { title: "Other" }, diffHash: preview.diffHash }, context)).rejects.toThrow("idempotency_conflict");
    state.prior.omni_product_request=null;
    await expect(authority.confirmMutation({ ...input, diffHash:preview.diffHash },context)).rejects.toThrow("idempotency_conflict");
    expect(state.writes).toBe(0);
  });
  it("replays only the original normalized variant set", async () => {
    const variant = { id: "00000000-0000-4000-8000-000000000020", sku: "QA", stock: 2, price_cents: 1000 };
    state.variants = [{ ...variant, package_id: null }];
    const before = state.variants;
    const request = { productId: input.productId, variants: [{ ...variant, stock: 3 }], clear: false };
    const preview = await authority.previewVariants(request, context);
    state.variants = [{ ...variant, stock: 3, package_id: null }];
    state.prior = { id: "audit-two", actor: context.userId, entity_id: input.productId, action: "mcp.store_set_variants", entity:"product_variants", before, omni_variant_request:{variants:preview.diff.variants.after,clear:false} };
    expect(await authority.confirmVariants({ ...request, diffHash: preview.diffHash }, context)).toEqual({ mode: "applied", changed: false, audit_id: "audit-two" });
    await expect(authority.confirmVariants({ ...request, variants: [{ ...variant, stock: 4 }], diffHash: preview.diffHash }, context)).rejects.toThrow("idempotency_conflict");
    state.prior.omni_variant_request=null;
    await expect(authority.confirmVariants({ ...request, diffHash:preview.diffHash },context)).rejects.toThrow("idempotency_conflict");
    expect(state.writes).toBe(0);
  });
  it("changed product refuses stale confirmation", async () => {
    const preview = await authority.previewMutation(input, context);
    state.row.title = "Someone else edited";
    await expect(authority.confirmMutation({ ...input, diffHash: preview.diffHash }, context)).rejects.toThrow(/stale_preview/);
    expect(state.writes).toBe(0);
  });
});
