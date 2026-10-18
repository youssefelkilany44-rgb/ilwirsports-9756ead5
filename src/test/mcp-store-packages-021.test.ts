// 021 T044 / FR-029 — store_manage_product_packages links and unlinks named variants to a package the same product owns.
// Owner decision 2026-10-19: link and unlink set product_variants.package_id. Behaviour: the authority, the Supabase client
// and the staff guard are mocked; the tool handler runs. The tool never writes a variant or an audit row itself.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ToolContext } from "@lovable.dev/mcp-js";
import tool from "@/lib/mcp/tools/store-manage-product-packages";

const h = vi.hoisted(() => ({
  preview: vi.fn(),
  confirm: vi.fn(),
  insert: vi.fn(),
  update: vi.fn(),
  packages: [] as Array<{ id: string; code: string; title: string }>,
  variants: [] as Array<{ id: string; package_id: string | null; size: string | null; color: string | null }>,
}));

vi.mock("@/lib/store/product-authority.server", () => ({
  previewVariantPackages: h.preview,
  confirmVariantPackages: h.confirm,
  StaffAccessError: class StaffAccessError extends Error {},
}));

vi.mock("@/lib/mcp/tools/_staff", () => ({
  STORE_ROLES: ["admin", "super_admin", "store_manager"],
  requireStaff: vi.fn(async () => ({ ok: true, userId: "staff-1" })),
  guardStaffError: vi.fn(() => ({ isError: true })),
}));

vi.mock("@/lib/mcp/tools/_admin", () => {
  const chain = (table: string) => {
    const c: any = {
      select: () => c,
      eq: () => c,
      order: () => c,
      maybeSingle: async () => ({ data: table === "products" ? { id: PRODUCT, title: "Kit", requires_package: false } : null, error: null }),
      insert: (...a: unknown[]) => (h.insert(table, ...a), Promise.resolve({ error: null })),
      update: (...a: unknown[]) => (h.update(table, ...a), { eq: () => ({ eq: () => Promise.resolve({ error: null }) }) }),
      then: (resolve: (v: unknown) => unknown) =>
        Promise.resolve({
          data: table === "product_packages" ? h.packages : table === "product_variants" ? h.variants : null,
          error: null,
        }).then(resolve),
    };
    return c;
  };
  return {
    errorResult: (message: string, code: string) => ({ isError: true, structuredContent: { error: { code, message } } }),
    jsonResult: (value: unknown) => ({ structuredContent: value }),
    supabaseForUser: () => ({}),
    supabaseServiceRole: () => ({ from: (table: string) => chain(table) }),
  };
});

const PRODUCT = "00000000-0000-4000-8000-000000000010";
const PKG = "00000000-0000-4000-8000-0000000000c1";
const V1 = "00000000-0000-4000-8000-0000000000a1";
const V2 = "00000000-0000-4000-8000-0000000000a2";
const HASH = "hash-from-authority-0001";
const ctx = { isAuthenticated: () => true, getToken: () => "t", getUserId: () => "staff-1" } as unknown as ToolContext;

type Result = { isError?: boolean; structuredContent?: Record<string, any> };
const run = (args: Record<string, unknown>) =>
  tool.handler({ product_id: PRODUCT, ...args } as never, ctx) as Promise<Result>;

beforeEach(() => {
  h.preview.mockReset();
  h.confirm.mockReset();
  h.insert.mockReset();
  h.update.mockReset();
  h.packages = [{ id: PKG, code: "kit-a", title: "Kit A" }];
  h.variants = [
    { id: V1, package_id: null, size: "M", color: "black" },
    { id: V2, package_id: null, size: "L", color: "black" },
  ];
});

describe("021 T044 link and unlink preview write nothing", () => {
  it("link previews through the authority and returns its diff_hash, with no write", async () => {
    h.preview.mockResolvedValue({ mode: "preview", diff: {}, diffHash: HASH });
    const r = await run({ action: "link", variant_ids: [V1, V2], package_id: PKG });
    expect(h.preview).toHaveBeenCalledWith(
      { productId: PRODUCT, action: "link", change: { variant_ids: [V1, V2], package_id: PKG } },
      expect.anything(),
    );
    expect(r.structuredContent?.diff_hash).toBe(HASH);
    expect(r.structuredContent?.confirmation_required).toBe(true);
    expect(h.insert).not.toHaveBeenCalled();
    expect(h.update).not.toHaveBeenCalled();
  });

  it("unlink previews with the variant list only", async () => {
    h.preview.mockResolvedValue({ mode: "preview", diff: {}, diffHash: HASH });
    await run({ action: "unlink", variant_ids: [V1] });
    expect(h.preview).toHaveBeenCalledWith(
      { productId: PRODUCT, action: "unlink", change: { variant_ids: [V1] } },
      expect.anything(),
    );
    expect(h.update).not.toHaveBeenCalled();
  });

  it("link without a package_id is refused before any read", async () => {
    const r = await run({ action: "link", variant_ids: [V1] });
    expect(r.structuredContent?.error?.code).toBe("missing_package_id");
    expect(h.preview).not.toHaveBeenCalled();
  });
});

describe("021 T044 confirm goes through the authority, never the tool", () => {
  it("confirm without diff_hash is refused and calls nothing", async () => {
    const r = await run({ action: "link", variant_ids: [V1], package_id: PKG, confirm: true });
    expect(r.structuredContent?.error?.code).toBe("diff_hash_required");
    expect(h.confirm).not.toHaveBeenCalled();
  });

  it("confirm with the hash calls the authority once and reports the change", async () => {
    h.confirm.mockResolvedValue({ mode: "applied", changed: true, audit_id: "a1" });
    const r = await run({ action: "link", variant_ids: [V1, V2], package_id: PKG, confirm: true, diff_hash: HASH });
    expect(h.confirm).toHaveBeenCalledWith(
      { productId: PRODUCT, action: "link", change: { variant_ids: [V1, V2], package_id: PKG }, diffHash: HASH },
      expect.anything(),
    );
    expect(r.isError).toBeUndefined();
    expect(r.structuredContent).toMatchObject({ changed: true, audit_id: "a1", action: "link" });
    expect(h.insert).not.toHaveBeenCalled();
    expect(h.update).not.toHaveBeenCalled();
  });

  it("a changed variant set is refused as stale_preview", async () => {
    h.confirm.mockRejectedValue(new Error("stale_preview"));
    const r = await run({ action: "unlink", variant_ids: [V1], confirm: true, diff_hash: HASH });
    expect(r.structuredContent?.error?.code).toBe("stale_preview");
  });
});

describe("021 T044 refusals map to stable codes", () => {
  it.each(["not_owned", "requires_package", "not_found", "no_variants"])("%s from the authority keeps its code", async (code) => {
    h.preview.mockRejectedValue(new Error(code));
    const r = await run({ action: "unlink", variant_ids: [V1] });
    expect(r.structuredContent?.error?.code).toBe(code);
  });

  it("list shows the packages and each variant's current package, read-only", async () => {
    const r = await run({ action: "list" });
    expect(r.structuredContent?.packages).toEqual([{ id: PKG, code: "kit-a", title: "Kit A" }]);
    expect(r.structuredContent?.variants).toHaveLength(2);
    expect(h.update).not.toHaveBeenCalled();
    expect(h.insert).not.toHaveBeenCalled();
  });
});
