/**
 * C2-06 · product audit failures are SURFACED, never silent, never blocking.
 *
 * Owner policy (pending decision, now implemented): if the audit row for a product mutation cannot be written,
 * the mutation stays applied (it already committed), the caller learns it with `audit_failed: true` plus a trace
 * id, and the server log carries the same trace id. The raw database text never reaches the caller.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = {
  auditFails: false,
  auditError: "store_audit_log is unavailable",
};

vi.mock("@/lib/mcp/tools/_admin-audit", () => ({
  logAdminMutation: async () => {
    if (state.auditFails) throw new Error(state.auditError);
  },
}));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {} }));

import { auditProductMutation } from "@/lib/store/product-authority.server";
import { auditSurface } from "@/lib/store/product-audit-surface";

const CTX = { userId: "00000000-0000-4000-8000-0000000000a1" } as never;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

describe("C2-06 · auditProductMutation reports the outcome instead of hiding it", () => {
  let errorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    state.auditFails = false;
    state.auditError = "store_audit_log is unavailable";
    errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    errorSpy.mockRestore();
  });

  it("a healthy audit write reports audit_failed false and no trace id", async () => {
    const outcome = await auditProductMutation(CTX, "store.product_draft_create", "p1", null, { id: "p1" });
    expect(outcome).toEqual({ audit_failed: false });
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("a failed audit write returns audit_failed true with a trace id, and logs that same trace id", async () => {
    state.auditFails = true;
    const outcome = await auditProductMutation(CTX, "store.product_unpublish", "p1", { is_active: true }, {});
    expect(outcome.audit_failed).toBe(true);
    if (!outcome.audit_failed) throw new Error("expected a failed audit outcome");
    expect(outcome.trace_id).toMatch(UUID);
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining("audit_failed"),
      expect.objectContaining({ trace_id: outcome.trace_id, action: "store.product_unpublish", entity_id: "p1" }),
    );
  });

  it("the raw database message never reaches the caller (it is logged server-side only)", async () => {
    state.auditFails = true;
    state.auditError = "duplicate key value violates unique constraint secret_leak_marker";
    const outcome = await auditProductMutation(CTX, "store.product_asset_attach", "p1", null, null);
    expect(JSON.stringify(outcome)).not.toContain("secret_leak_marker");
    expect(outcome).toMatchObject({ audit_failed: true });
  });

  it("never throws, so a committed mutation is never reported as failed by a rejected promise", async () => {
    state.auditFails = true;
    await expect(
      auditProductMutation(CTX, "store.product_variants_set", "p1", null, []),
    ).resolves.toMatchObject({ audit_failed: true });
  });
});

describe("C2-06 · the MCP response carries the outcome at the top level", () => {
  it("a failed audit maps to audit_failed true plus the trace id", () => {
    expect(auditSurface({ audit_failed: true, trace_id: "11111111-2222-4333-8444-555555555555" })).toEqual({
      audit_failed: true,
      audit_trace_id: "11111111-2222-4333-8444-555555555555",
    });
  });

  it("a healthy or absent audit outcome maps to audit_failed false with no trace id", () => {
    expect(auditSurface({ audit_failed: false })).toEqual({ audit_failed: false });
    expect(auditSurface({})).toEqual({ audit_failed: false });
  });

  it("a failure without a usable trace id is still reported as a failure, with no invented id", () => {
    const surfaced = auditSurface({ audit_failed: true });
    expect(surfaced.audit_failed).toBe(true);
    expect(surfaced.audit_trace_id).toBeUndefined();
  });
});
