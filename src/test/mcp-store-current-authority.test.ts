import { beforeEach, describe, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({ allowed: true, writes: 0, auditReads: 0,
  row: { id: "00000000-0000-4000-8000-000000000010", title: "Before", status: "draft" }, rpc: vi.fn() }));
vi.mock("@/lib/staff-guard.server", () => {
  class StaffAccessError extends Error {}
  return { StaffAccessError, STORE_WRITE_ROLES: ["admin", "store_manager"], assertStaff: vi.fn(async () => {
    if (!state.allowed) throw new StaffAccessError(); return ["store_manager"];
  }) };
});
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {
  from: (table: string) => {
    const query = { select: () => query, eq: () => query,
      maybeSingle: async () => {
        if (table === "store_audit_log") { state.auditReads++; return { data: null, error: null }; }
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
  state.allowed = true; state.writes = 0; state.row.title = "Before"; state.rpc.mockReset();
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
  it("changed product refuses stale confirmation", async () => {
    const preview = await authority.previewMutation(input, context);
    state.row.title = "Someone else edited";
    await expect(authority.confirmMutation({ ...input, diffHash: preview.diffHash }, context)).rejects.toThrow(/stale_preview/);
    expect(state.writes).toBe(0);
  });
});
