import { beforeEach, describe, expect, it, vi } from "vitest";
import tool from "@/lib/mcp/tools/store-bulk-update-products";

const h = vi.hoisted(() => ({ allowed: true, legacy: vi.fn(), preview: vi.fn(), publish: vi.fn() }));
vi.mock("@/lib/mcp/tools/_staff", () => ({
  requireStaff: async () => h.allowed ? { ok: true, userId: "staff" } : { ok: false },
  guardStaffError: () => ({ isError: true, code: "STAFF_REQUIRED" }), STORE_ROLES: ["admin"],
}));
vi.mock("@/lib/mcp/tools/_admin", () => ({
  supabaseServiceRole: () => ({}), jsonResult: (data: unknown) => ({ data }),
  errorResult: (message: string, code: string) => ({ isError: true, code, message }),
}));
vi.mock("@/lib/store-order-ops.server", () => ({
  storeBulkUpdateProducts: h.legacy, storeToolResult: (result: unknown) => result,
}));
vi.mock("@/lib/store/product-authority.server", () => ({
  previewProductPublication: h.preview, publishProduct: h.publish,
  PublicationConfirmationError: class extends Error { constructor(public code: string) { super(code); } },
  PublishNotReadyError: class extends Error { reasons = ["missing_image"]; },
  StaffAccessError: class extends Error {},
}));
const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const run = (input: Record<string, unknown>) => (tool as any).handler({
  product_ids: [A, B], set: { active: true }, confirm: false, dry_run: false, ...input,
}, {});
beforeEach(() => {
  vi.clearAllMocks(); h.allowed = true;
  h.preview.mockImplementation(async ({ productId }) => ({ product_id: productId, publishable: true, confirm_token: `token-${productId}` }));
  h.publish.mockImplementation(async ({ productId }) => ({ id: productId, published: true, read_back: "verified", audit_id: `receipt-${productId}` }));
  h.legacy.mockResolvedValue({ ok: true, data: { applied: 2 } });
});

describe("bulk publication delegates signed independent operations", () => {
  it("does not let a legacy plan hash authorize publication", async () => {
    const result = await run({ confirm: true, plan_hash: "a".repeat(64) });
    expect(result.data.phase).toBe("preview");
    expect(h.preview).toHaveBeenCalledTimes(2);
    expect(h.publish).not.toHaveBeenCalled(); expect(h.legacy).not.toHaveBeenCalled();
  });
  it("refuses mixed editing and activation before either operation", async () => {
    expect((await run({ set: { active: true, price_cents: 1000 } })).code).toBe("separate_publication_required");
    expect(h.preview).not.toHaveBeenCalled(); expect(h.publish).not.toHaveBeenCalled(); expect(h.legacy).not.toHaveBeenCalled();
  });
  it("uses one matching token for each product and reports partial results", async () => {
    h.publish.mockRejectedValueOnce(new Error("private database failure"));
    const result = await run({ confirm: true, publication_commands: [
      { product_id: A, confirm_token: "token-a" }, { product_id: B, confirm_token: "token-b" },
    ] });
    expect(h.publish).toHaveBeenNthCalledWith(1, { productId: A, confirmToken: "token-a" }, expect.objectContaining({ userId: "staff" }));
    expect(h.publish).toHaveBeenNthCalledWith(2, { productId: B, confirmToken: "token-b" }, expect.anything());
    expect(result.data.items[0]).toMatchObject({ product_id: A, result: null, error: "publication_unavailable" });
    expect(result.data.items[1].result).toMatchObject({ published: true, read_back: "verified" });
    expect(result.data.all_or_nothing).toBe(false); expect(h.legacy).not.toHaveBeenCalled();
  });
  it.each([
    { confirm: false, publication_commands: [{ product_id: A, confirm_token: "a" }] },
    { confirm: true, dry_run: true, publication_commands: [{ product_id: A, confirm_token: "a" }, { product_id: B, confirm_token: "b" }] },
    { confirm: true, publication_commands: [{ product_id: A, confirm_token: "a" }, { product_id: A, confirm_token: "a" }] },
    { product_ids: [A, A] },
  ])("refuses ambiguous command sets without publishing", async input => {
    expect((await run(input)).code).toBe("invalid_input"); expect(h.publish).not.toHaveBeenCalled();
  });
  it("preserves ordinary edits and unpublish on the existing service", async () => {
    const input = { set: { active: false, price_cents: 1000 }, confirm: true, plan_hash: "a".repeat(64) };
    await run(input);
    expect(h.legacy).toHaveBeenCalledWith({}, expect.objectContaining(input));
    expect(h.preview).not.toHaveBeenCalled(); expect(h.publish).not.toHaveBeenCalled();
  });
  it("denies staff access before reading or writing either path", async () => {
    h.allowed = false;
    expect((await run({})).code).toBe("STAFF_REQUIRED");
    expect(h.preview).not.toHaveBeenCalled(); expect(h.publish).not.toHaveBeenCalled(); expect(h.legacy).not.toHaveBeenCalled();
  });
});
