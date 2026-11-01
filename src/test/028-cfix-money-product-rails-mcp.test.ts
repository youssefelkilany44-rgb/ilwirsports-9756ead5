// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  roles: ["admin"] as string[],
  userId: "11111111-1111-4111-8111-111111111111",
  roleRpc: vi.fn(async (_name: string, args: { _user_id: string; _role: string }) => ({
    data: args._user_id === h.userId &&
      (h.roles.includes(args._role) || (args._role === "admin" && h.roles.includes("super_admin"))), error: null,
  })),
  rpc: vi.fn(async (_name: string, _params: unknown): Promise<{ data: { ok: boolean } | null; error: { message: string } | null }> => ({ data: { ok: true }, error: null })),
  directError: null as { message: string } | null,
  directUpdate: vi.fn(),
  productPrice: 1000,
  createDraft: vi.fn(async () => ({ id: "55555555-5555-4555-8555-555555555555", slug: "test-product" })),
  publish: vi.fn(async () => ({})),
  setVariants: vi.fn(async () => ({})),
  redeem: vi.fn(async () => ({ ok: true })),
}));

vi.mock("@lovable.dev/mcp-js", () => ({ defineTool: (value: unknown) => value }));
vi.mock("@/lib/mcp/tools/_confirm-token", () => ({
  fingerprintConfirmState: () => "fingerprint",
  issueConfirmToken: () => "token",
  redeemConfirmTokens: h.redeem,
}));
vi.mock("@/lib/mcp/tools/store-create-product-from-json", () => ({ slugifyProductTitle: () => "test-product" }));
vi.mock("@/lib/store/product-authority.server", () => ({
  createProductDraft: h.createDraft, publishProduct: h.publish, setVariants: h.setVariants,
}));
vi.mock("@/lib/mcp/tools/_admin", () => ({
  supabaseForUser: () => ({ rpc: h.roleRpc }),
  errorResult: (message: string, code: string) => ({ isError: true, structuredContent: { error: { code, message } } }),
  jsonResult: (data: unknown) => ({ structuredContent: data }),
  supabaseServiceRole: () => ({
    rpc: h.rpc,
    from(table: string) {
      const chain = {
        select: () => chain,
        eq: () => chain,
        limit: () => chain,
        maybeSingle: async () => table === "products"
          ? { data: { id: "55555555-5555-4555-8555-555555555555", title: "Test product", product_kind: "physical", price_cents: h.productPrice, is_active: true, payment_rails: { hitpay: true, whatsapp: true, duitnow: true } }, error: null }
          : { data: null, error: null },
        update: (value: unknown) => { h.directUpdate(value); return chain; },
        insert: async () => ({ error: null }),
        then: (resolve: (value: unknown) => void) => resolve({ error: h.directError }),
      };
      return chain;
    },
  }),
}));

import setRailsTool from "@/lib/mcp/tools/admin-set-product-payment-rails";
import createTool from "@/lib/mcp/tools/admin-create-advanced-product";
type Tool = { handler(input: Record<string, unknown>, context: object): Promise<{ isError?: boolean; structuredContent: { error: { code: string; message: string }; payment_rails?: unknown } }> };
const actor = "11111111-1111-4111-8111-111111111111";
const product = "55555555-5555-4555-8555-555555555555";
const rails = { hitpay: true, whatsapp: false, duitnow: true };
const staffContext = () => ({ isAuthenticated: () => true, getUserId: () => h.userId });

beforeEach(() => {
  vi.clearAllMocks();
  h.roles = ["admin"];
  h.userId = actor;
  h.directError = null;
  h.productPrice = 1000;
  h.rpc.mockReset().mockResolvedValue({ data: { ok: true }, error: null });
  h.setVariants.mockReset().mockResolvedValue({});
});

describe("MCP product rail audit boundary", () => {
  it.each(["admin", "super_admin", "store_manager"])(
    "uses the real has_role semantics for an authorized %s",
    async (role) => {
      h.roles = [role];
      const result = await (setRailsTool as unknown as Tool).handler({
        product_id: product, payment_rails: rails, confirm_token: "token",
      }, staffContext());
      expect(result.isError).not.toBe(true);
      expect(h.roleRpc).toHaveBeenCalledWith("has_role", {
        _user_id: actor, _role: role === "super_admin" ? "admin" : role,
      });
      expect(h.rpc).toHaveBeenCalledWith("admin_set_product_payment_rails_atomic", {
        p_actor: actor, p_product_id: product, p_rails: rails,
      });
    },
  );

  it("denies a moderator before calling the service-only mutation", async () => {
    h.roles = ["moderator"];
    const result = await (setRailsTool as unknown as Tool).handler({
      product_id: product, payment_rails: rails, confirm_token: "token",
    }, staffContext());
    expect(result.isError).toBe(true);
    expect(result.structuredContent.error.code).toBe("forbidden");
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("uses the atomic authority for a confirmed rail update", async () => {
    const result = await (setRailsTool as unknown as Tool).handler({ product_id: product, payment_rails: rails, confirm_token: "token" }, staffContext());
    expect(result.isError).not.toBe(true);
    expect(h.rpc).toHaveBeenCalledWith("admin_set_product_payment_rails_atomic", { p_actor: actor, p_product_id: product, p_rails: rails });
    expect(h.directUpdate).not.toHaveBeenCalled();
  });

  it("reports a paid-variant refusal with its specific error code", async () => {
    h.productPrice = 0;
    h.rpc.mockResolvedValue({ data: null, error: { message: "product_needs_a_rail" } });
    const result = await (setRailsTool as unknown as Tool).handler({ product_id: product,
      payment_rails: { hitpay: false, whatsapp: false, duitnow: false }, confirm_token: "token" }, staffContext());
    expect(result.isError).toBe(true);
    expect(result.structuredContent.error.code).toBe("product_needs_a_rail");
  });

  it("leaves a recoverable inactive draft and never publishes or claims rails when saving rails fails", async () => {
    h.directError = { message: "database unavailable" };
    h.rpc.mockResolvedValue({ data: null, error: { message: "database unavailable" } });
    const result = await (createTool as unknown as Tool).handler({
      title: "Test product", price_cents: 1000, product_type: "physical", is_published: true,
      payment_rails: rails, confirm_token: "token",
    }, staffContext());
    expect(h.createDraft).toHaveBeenCalledTimes(1);
    expect(result.isError).toBe(true);
    expect(result.structuredContent.error.code).toBe("product_rails_update_failed");
    expect(result.structuredContent.error.message).toContain(product);
    expect(result.structuredContent).not.toHaveProperty("payment_rails");
    expect(h.publish).not.toHaveBeenCalled();
  });

  it("can publish only after the requested draft rails were atomically saved", async () => {
    const result = await (createTool as unknown as Tool).handler({
      title: "Test product", price_cents: 1000, product_type: "physical", is_published: true,
      payment_rails: rails, confirm_token: "token",
    }, staffContext());
    expect(result.isError).not.toBe(true);
    expect(result.structuredContent).toMatchObject({ product_id: product, payment_rails: rails });
    expect(h.rpc).toHaveBeenCalledWith("admin_set_product_payment_rails_atomic", { p_actor: actor, p_product_id: product, p_rails: rails });
    expect(h.publish).toHaveBeenCalledTimes(1);
    expect(h.rpc.mock.invocationCallOrder[0]).toBeLessThan(h.publish.mock.invocationCallOrder[0]);
  });

  it("preserves the draft and refuses publication when variant save fails", async () => {
    h.setVariants.mockRejectedValue(new Error("[product_busy] Product is being edited — retry the variant change."));
    const result = await (createTool as unknown as Tool).handler({
      title: "Test product", price_cents: 1000, product_type: "physical", is_published: true,
      inventory_count: 3, payment_rails: rails, confirm_token: "token",
    }, staffContext());
    expect(result.isError).toBe(true);
    expect(result.structuredContent.error.code).toBe("draft_variants_unconfirmed");
    expect(result.structuredContent.error.message).toContain(product);
    expect(result.structuredContent.error.message).toMatch(/draft.*variant.*retry/i);
    expect(h.publish).not.toHaveBeenCalled();
  });

  it("can publish after the requested variants were saved", async () => {
    const result = await (createTool as unknown as Tool).handler({
      title: "Test product", price_cents: 1000, product_type: "physical", is_published: true,
      inventory_count: 3, payment_rails: rails, confirm_token: "token",
    }, staffContext());
    expect(result.isError).not.toBe(true);
    expect(h.setVariants).toHaveBeenCalledTimes(1);
    expect(h.publish).toHaveBeenCalledTimes(1);
    expect(h.setVariants.mock.invocationCallOrder[0]).toBeLessThan(h.publish.mock.invocationCallOrder[0]);
  });
});
