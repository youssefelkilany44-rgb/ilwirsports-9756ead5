// Behaviour proof for the publish field-patch allow-list. store_publish_product_with_confirmation may apply one
// explicit field_patch draft at confirm time, and only fields in ALLOWED_PATCH_FIELDS may be applied. The copy of the
// refusal text changed in T160 (be2060ca3), so this file pins the rule by calling the handler, not by source text.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ToolContext } from "@lovable.dev/mcp-js";
import publishTool from "@/lib/mcp/tools/store-publish-product-with-confirmation";

const h = vi.hoisted(() => ({
  draft: null as null | { id: string; product_id: string; snapshot: unknown },
  updateProductDraft: vi.fn(),
  publishProduct: vi.fn(),
}));

vi.mock("@/lib/mcp/tools/_staff", () => ({
  requireStaff: vi.fn(async () => ({ ok: true, userId: "staff-1", role: "store_manager" })),
  guardStaffError: vi.fn(() => ({ isError: true })),
  STORE_ROLES: ["admin", "super_admin", "store_manager"],
}));
vi.mock("@/lib/mcp/tools/_confirm-token", () => ({
  issueConfirmToken: vi.fn(() => "token"),
  fingerprintConfirmState: vi.fn(() => "fp"),
  redeemConfirmTokens: vi.fn(async () => ({ ok: true })),
}));
vi.mock("@/lib/mcp/tools/_admin", () => ({
  errorResult: (message: string, code: string) => ({ isError: true, structuredContent: { error: { code, message } } }),
  jsonResult: (value: unknown) => ({ structuredContent: value }),
  supabaseServiceRole: () => ({
    from: (table: string) => {
      if (table === "product_ai_drafts") {
        const q: Record<string, unknown> = {};
        for (const m of ["select", "eq", "order", "limit"]) q[m] = vi.fn(() => q);
        q.maybeSingle = vi.fn(async () => ({ data: h.draft, error: null }));
        q.then = (resolve: (v: unknown) => unknown) => Promise.resolve({ data: h.draft ? [h.draft] : [], error: null }).then(resolve);
        return q;
      }
      // products: the fresh readiness read. Any product row is enough; the allow-list runs after it.
      const q: Record<string, unknown> = {};
      for (const m of ["select", "eq"]) q[m] = vi.fn(() => q);
      q.maybeSingle = vi.fn(async () => ({ data: { id: "p1", title: "Jersey" }, error: null }));
      return q;
    },
  }),
}));
vi.mock("@/lib/store/product-authority.server", () => ({
  updateProductDraft: h.updateProductDraft,
  publishProduct: h.publishProduct,
  PublishNotReadyError: class PublishNotReadyError extends Error {
    reasons: string[] = [];
  },
}));

const PRODUCT = "00000000-0000-4000-8000-000000000001";
const DRAFT_ID = "00000000-0000-4000-8000-0000000000d1";
const ctx = { isAuthenticated: () => true, getToken: () => "t", getUserId: () => "staff-1" } as unknown as ToolContext;

const run = (args: Record<string, unknown>) =>
  (publishTool as unknown as { handler: (a: unknown, c: unknown) => Promise<any> }).handler(
    { product_id: PRODUCT, confirm_token: "token", apply_draft_id: DRAFT_ID, ...args },
    ctx,
  );

beforeEach(() => {
  vi.clearAllMocks();
  h.updateProductDraft.mockResolvedValue({});
  h.publishProduct.mockResolvedValue({ id: PRODUCT });
});

describe("publish applies only allow-listed field patches (behaviour)", () => {
  it("refuses a field_patch that carries a non-patchable field, before any write", async () => {
    h.draft = { id: DRAFT_ID, product_id: PRODUCT, snapshot: { kind: "field_patch", patch: { title: "New", owner_id: "x" } } };

    const r = await run({});

    expect(r.isError).toBe(true);
    expect(r.structuredContent.error.code).toBe("unknown_field");
    expect(h.updateProductDraft).not.toHaveBeenCalled();
    expect(h.publishProduct).not.toHaveBeenCalled();
  });

  it("applies an allow-listed field_patch and then publishes (control)", async () => {
    h.draft = { id: DRAFT_ID, product_id: PRODUCT, snapshot: { kind: "field_patch", patch: { title: "New" } } };

    const r = await run({});

    expect(r.isError).toBeUndefined();
    expect(h.updateProductDraft).toHaveBeenCalledTimes(1);
    expect(h.publishProduct).toHaveBeenCalledTimes(1);
  });
});
