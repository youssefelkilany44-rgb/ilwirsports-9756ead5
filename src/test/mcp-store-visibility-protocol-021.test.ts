// 021 converge T067 / FR-020 / FR-030 — store_set_product_active runs restore, archive and unpublish through the
// preview/confirm protocol. Behaviour, not source text: the authority and the Supabase client are mocked, and the
// tool handler is called directly.
//
// Disposition: this file previously pinned source strings (the tool-level hash comparison and a tool-level archive
// insert). Both moved: the hash check and the single audit row now belong to the authority's confirm RPC
// (confirm_store_product_mutation, which writes one audit row through the products trigger). The source pins were
// replaced by these behaviour assertions, not weakened. Database-side proof is in 021-t067-visibility-durable-audit.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ToolContext } from "@lovable.dev/mcp-js";
import storeSetProductActive from "@/lib/mcp/tools/store-set-product-active";

const h = vi.hoisted(() => ({
  previewVisibilityChange: vi.fn(),
  confirmVisibilityChange: vi.fn(),
  insert: vi.fn(),
  product: { current: null as Record<string, unknown> | null },
}));

vi.mock("@/lib/store/product-authority.server", () => ({
  previewVisibilityChange: h.previewVisibilityChange,
  confirmVisibilityChange: h.confirmVisibilityChange,
}));

vi.mock("@/lib/mcp/tools/_staff", () => ({
  STORE_ROLES: ["admin", "super_admin", "store_manager"],
  requireStaff: vi.fn(async () => ({ ok: true, userId: "staff-1" })),
  guardStaffError: vi.fn(() => ({ isError: true })),
}));

vi.mock("@/lib/mcp/tools/_admin", () => ({
  errorResult: (message: string, code: string) => ({ isError: true, structuredContent: { error: { code, message } } }),
  jsonResult: (value: unknown) => ({ structuredContent: value }),
  supabaseServiceRole: () => ({
    from: (table: string) => {
      if (table === "store_audit_log") return { insert: h.insert };
      return {
        select: () => ({
          eq: () => ({ maybeSingle: async () => ({ data: h.product.current, error: null }) }),
        }),
      };
    },
  }),
}));

const PRODUCT = "00000000-0000-4000-8000-000000000010";
const HASH = "hash-from-authority-0001";
const ctx = { isAuthenticated: () => true, getToken: () => "t", getUserId: () => "staff-1" } as unknown as ToolContext;

function live() {
  return { id: PRODUCT, title: "Jersey", slug: "jersey", is_active: true, status: "published", catalog_visible: true };
}
function archived() {
  return { id: PRODUCT, title: "Jersey", slug: "jersey", is_active: false, status: "archived", catalog_visible: false };
}

type Result = { isError?: boolean; structuredContent?: Record<string, any> };
const run = (args: Record<string, unknown>) =>
  storeSetProductActive.handler({ product_id: PRODUCT, mode: "unpublish", confirm: false, ...args } as never, ctx) as Promise<Result>;

beforeEach(() => {
  h.previewVisibilityChange.mockReset();
  h.confirmVisibilityChange.mockReset();
  h.insert.mockReset();
  h.product.current = live();
});

describe("021 T067 preview writes nothing and returns the authority's hash", () => {
  it("preview calls the authority preview and returns its diff_hash", async () => {
    h.previewVisibilityChange.mockResolvedValue({ mode: "preview", diff: {}, diffHash: HASH });
    const r = await run({ mode: "unpublish", confirm: false });
    expect(h.previewVisibilityChange).toHaveBeenCalledWith({ productId: PRODUCT, mode: "unpublish" }, expect.anything());
    expect(h.confirmVisibilityChange).not.toHaveBeenCalled();
    expect(h.insert).not.toHaveBeenCalled();
    expect(r.structuredContent?.diff_hash).toBe(HASH);
    expect(r.structuredContent?.confirmation_required).toBe(true);
  });
});

describe("021 T067 confirm needs the previewed hash", () => {
  it("confirm without diff_hash is refused and writes nothing", async () => {
    const r = await run({ mode: "unpublish", confirm: true });
    expect(r.isError).toBe(true);
    expect(r.structuredContent?.error?.code).toBe("diff_hash_required");
    expect(h.confirmVisibilityChange).not.toHaveBeenCalled();
  });

  it("confirm with the hash passes it to the authority, which owns the stale check", async () => {
    h.confirmVisibilityChange.mockResolvedValue({ mode: "applied", changed: true, audit_id: "a1", row: { is_active: false, status: "draft", catalog_visible: false } });
    const r = await run({ mode: "unpublish", confirm: true, diff_hash: HASH });
    expect(h.confirmVisibilityChange).toHaveBeenCalledWith({ productId: PRODUCT, mode: "unpublish", diffHash: HASH }, expect.anything());
    expect(r.isError).toBeUndefined();
    expect(r.structuredContent?.is_active).toBe(false);
  });

  it("a changed product is refused as stale_preview, never silently applied", async () => {
    h.confirmVisibilityChange.mockRejectedValue(new Error("stale_preview"));
    const r = await run({ mode: "archive", confirm: true, diff_hash: HASH });
    expect(r.isError).toBe(true);
    expect(r.structuredContent?.error?.code).toBe("stale_preview");
  });
});

describe("021 T067 one audit row per change, written by the database, not the tool", () => {
  it.each(["unpublish", "archive", "restore"])("%s writes no tool-level audit row", async (mode) => {
    if (mode === "restore") h.product.current = archived();
    h.confirmVisibilityChange.mockResolvedValue({ mode: "applied", changed: true, audit_id: "a1", row: { is_active: false, status: "draft", catalog_visible: false } });
    await run({ mode, confirm: true, diff_hash: HASH });
    expect(h.confirmVisibilityChange).toHaveBeenCalledTimes(1);
    expect(h.insert).not.toHaveBeenCalled();
  });

  it("all three modes preview through the same authority, not a direct write", async () => {
    h.previewVisibilityChange.mockResolvedValue({ mode: "preview", diff: {}, diffHash: HASH });
    for (const mode of ["unpublish", "archive", "restore"]) {
      // restore is only valid on an archived product; the tool refuses it earlier otherwise.
      h.product.current = mode === "restore" ? archived() : live();
      await run({ mode, confirm: false });
    }
    expect(h.previewVisibilityChange.mock.calls.map((c) => c[0].mode)).toEqual(["unpublish", "archive", "restore"]);
  });
});

describe("021 T067 refusals and replays", () => {
  it.each(["unpublish", "archive", "restore"])("replays %s through the authority even after state changes", async (mode) => {
    h.product.current = mode === "archive" ? archived() : { ...live(), is_active: false, status: "draft", catalog_visible: false };
    h.confirmVisibilityChange.mockResolvedValue({ mode: "applied", changed: false, audit_id: "original", row: h.product.current });
    const r = await run({ mode, confirm: true, diff_hash: HASH });
    expect(r.structuredContent?.unchanged).toBe(true);
    expect(r.structuredContent?.audit_id).toBe("original");
    expect(h.confirmVisibilityChange).toHaveBeenCalledWith({ productId: PRODUCT, mode, diffHash: HASH }, expect.anything());
  });

  it("already archived state never bypasses confirmation hash validation", async () => {
    h.product.current = archived();
    const r = await run({ mode: "archive", confirm: true });
    expect(r.structuredContent?.error?.code).toBe("diff_hash_required");
    expect(h.confirmVisibilityChange).not.toHaveBeenCalled();
  });

  it("restore of a product that is not archived is refused by the authority's preview", async () => {
    h.previewVisibilityChange.mockRejectedValue(new Error("not_archived"));
    const r = await run({ mode: "restore", confirm: false });
    expect(r.isError).toBe(true);
    expect(r.structuredContent?.error?.code).toBe("not_archived");
  });
});
