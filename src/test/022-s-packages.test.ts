import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  rows: [] as Record<string, unknown>[],
  rpc: vi.fn(),
}));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {
  from: (table: string) => {
    const result = () => ({ data: table === "products" ? { id: PRODUCT } : table === "product_variants" ? h.rows : null, error: null });
    const q: any = { select: () => q, eq: () => q, order: () => q,
      maybeSingle: async () => result(), then: (resolve: (value: unknown) => unknown) => Promise.resolve(result()).then(resolve) };
    return q;
  },
  rpc: (...args: unknown[]) => h.rpc(...args),
} }));
vi.mock("@/lib/staff-guard.server", () => ({
  assertStaff: vi.fn(async () => ["store_manager"]),
  STORE_WRITE_ROLES: ["admin", "store_manager"],
  StaffAccessError: class StaffAccessError extends Error {},
}));
import { previewVariants, confirmVariants, previewVariantPackages, confirmVariantPackages } from "@/lib/store/product-authority.server";

const PRODUCT = "11111111-1111-4111-8111-111111111111";
const VARIANT = "22222222-2222-4222-8222-222222222222";
const PACKAGE = "33333333-3333-4333-8333-333333333333";
const OTHER_PACKAGE = "44444444-4444-4444-8444-444444444444";
const context = { userId: "55555555-5555-4555-8555-555555555555", supabase: {} as never };
const variant = { id: VARIANT, sku: "KIT-M", size: "M", color: "black", stock: 5, price_cents: 1900 };
const request = (rows: (typeof variant & { package_id?: string | null })[]) => ({ productId: PRODUCT, variants: rows, clear: false });

beforeEach(() => {
  h.rows = [{ ...variant, product_id: PRODUCT, package_id: PACKAGE }];
  h.rpc.mockReset().mockResolvedValue({ data: { changed: true, audit_id: "audit-one" }, error: null });
});

describe("T012 package omission is unchanged at the real authority boundary", () => {
  it("shows the retained package in preview and sends the same value to the atomic confirm RPC", async () => {
    const input = request([{ ...variant, stock: 9 }]);
    const preview = await previewVariants(input, context);
    expect(preview.diff.variants.after).toEqual([{ ...variant, stock: 9, package_id: PACKAGE }]);
    expect(h.rpc).not.toHaveBeenCalled();
    await confirmVariants({ ...input, diffHash: preview.diffHash }, context);
    expect(h.rpc).toHaveBeenCalledOnce();
    expect(h.rpc.mock.calls[0][0]).toBe("confirm_store_variant_set");
    expect(h.rpc.mock.calls[0][1].p_variants).toEqual(preview.diff.variants.after);
  });

  it("explicit null is still an intentional unlink", async () => {
    const input = request([{ ...variant, package_id: null }]);
    const preview = await previewVariants(input, context);
    await confirmVariants({ ...input, diffHash: preview.diffHash }, context);
    expect(h.rpc.mock.calls[0][1].p_variants[0].package_id).toBeNull();
  });

  it("an explicit replacement package is respected", async () => {
    const input = request([{ ...variant, package_id: OTHER_PACKAGE }]);
    const preview = await previewVariants(input, context);
    await confirmVariants({ ...input, diffHash: preview.diffHash }, context);
    expect(h.rpc.mock.calls[0][1].p_variants[0].package_id).toBe(OTHER_PACKAGE);
  });

  it("a new variant never inherits another variant's package", async () => {
    const input = request([{ ...variant, id: "66666666-6666-4666-8666-666666666666" }]);
    const preview = await previewVariants(input, context);
    expect((preview.diff.variants.after as any[])[0].package_id).toBeNull();
  });

  it("a package change after preview refuses the old hash without a write", async () => {
    const input = request([{ ...variant, stock: 9 }]);
    const preview = await previewVariants(input, context);
    h.rows[0].package_id = OTHER_PACKAGE;
    await expect(confirmVariants({ ...input, diffHash: preview.diffHash }, context)).rejects.toThrow("stale_preview");
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("preserves the database collision identity for the MCP's specific safe refusal", async () => {
    const input = { productId: PRODUCT, action: "unlink" as const, change: { variant_ids: [VARIANT] } };
    const preview = await previewVariantPackages(input, context);
    h.rpc.mockResolvedValue({ data: null, error: {
      code: "23505", constraint: "product_variants_package_size_color_unique",
      message: 'duplicate key value violates unique constraint "product_variants_package_size_color_unique"',
    } });
    await expect(confirmVariantPackages({ ...input, diffHash: preview.diffHash }, context)).rejects.toMatchObject({
      code: "23505", constraint: "product_variants_package_size_color_unique",
    });
  });
});
