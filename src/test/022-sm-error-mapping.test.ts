import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ToolContext } from "@lovable.dev/mcp-js";
import diagnoseProduct from "@/lib/mcp/tools/admin-diagnose-product";
import getProductDetail from "@/lib/mcp/tools/admin-get-product-detail";
import listProducts from "@/lib/mcp/tools/admin-list-products";
import attachProductMedia from "@/lib/mcp/tools/attach-product-media-with-confirmation";
import createDigitalUpload from "@/lib/mcp/tools/store-create-digital-upload";
import managePromoCode from "@/lib/mcp/tools/store-manage-promo-code";
import setProductActive from "@/lib/mcp/tools/store-set-product-active";
import updateLiveProduct from "@/lib/mcp/tools/store-update-live-product";
import { wrapTool } from "@/lib/mcp/_telemetry";

const h = vi.hoisted(() => ({
  dbError: { code: "42501", message: "permission denied for relation discount_codes" },
}));

vi.mock("@/lib/mcp/tools/_staff", () => ({
  STORE_ROLES: ["admin", "super_admin", "store_manager"],
  requireStaff: vi.fn(async () => ({ ok: true, userId: "staff-1" })),
  guardStaffError: vi.fn(() => ({ isError: true })),
}));

vi.mock("@/lib/mcp/tools/_admin", () => ({
  requireAdmin: vi.fn(async () => ({ ok: true, userId: "staff-1" })),
  errorResult: (message: string, code = "tool_error") => ({
    content: [{ type: "text", text: `[${code}] ${message}` }],
    structuredContent: { error: { code, message } },
    isError: true,
  }),
  jsonResult: (payload: unknown) => ({ content: [], structuredContent: payload }),
  supabaseServiceRole: () => ({
    from: () => {
      const result = { data: null, error: h.dbError };
      const q: any = {
        select: () => q,
        order: () => q,
        limit: () => q,
        eq: () => q,
        maybeSingle: async () => result,
        then: (resolve: (value: typeof result) => unknown, reject: (reason: unknown) => unknown) =>
          Promise.resolve(result).then(resolve, reject),
      };
      return q;
    },
  }),
}));

const ctx = {
  isAuthenticated: () => true,
  getUserId: () => "staff-1",
} as unknown as ToolContext;

type WrappedTool = { handler: (input: unknown, context: ToolContext) => unknown | Promise<unknown> };

beforeEach(() => {
  h.dbError = { code: "42501", message: "permission denied for relation discount_codes" };
});

describe("022 T163 MCP database error mapping", () => {
  it("maps Postgres permission errors to a safe code, tool name, message, and hint", async () => {
    const wrapped = wrapTool(managePromoCode);
    const result = await wrapped.handler({ action: "list" } as never, ctx);
    const text = (result as any).content[0].text as string;

    expect(text).toMatch(/^\[not_permitted\] store_manage_promo_code: .+ — .+/);
    expect(text).not.toContain("permission denied for relation discount_codes");
    expect((result as any).structuredContent.error.code).toBe("not_permitted");
    expect((result as any).structuredContent.error.message).not.toContain("permission denied for relation discount_codes");
  });

  it.each([
    ["admin_diagnose_product", diagnoseProduct, { product_id: "00000000-0000-4000-8000-000000000001" }],
    ["admin_get_product_detail", getProductDetail, { product_id: "00000000-0000-4000-8000-000000000001" }],
    ["admin_list_products", listProducts, {}],
    ["attach_product_media_with_confirmation", attachProductMedia, {
      product_id: "00000000-0000-4000-8000-000000000001",
      image_url: "https://example.test/image.webp",
      rights: "owned",
    }],
    ["store_create_digital_upload", createDigitalUpload, {
      product_id: "00000000-0000-4000-8000-000000000001",
      ext: "pdf",
    }],
    ["store_set_product_active", setProductActive, {
      product_id: "00000000-0000-4000-8000-000000000001",
    }],
    ["store_update_live_product", updateLiveProduct, {
      product_id: "00000000-0000-4000-8000-000000000001",
      patch: { title: "Updated title" },
    }],
  ] as const)("sanitizes returned Postgres errors from %s", async (toolName, tool, input) => {
    h.dbError = {
      code: "42501",
      message: "permission denied for relation products; role service_role; secret detail",
    };
    const wrapped = wrapTool(tool) as unknown as WrappedTool;
    const result = await wrapped.handler(input, ctx);
    const text = (result as any).content[0].text as string;

    expect(text).toMatch(new RegExp(`^\\[not_permitted\\] ${toolName}: .+ — .+`));
    expect(text).not.toContain("permission denied for relation products");
    expect(text).not.toContain("secret detail");
    expect((result as any).structuredContent.error.code).toBe("not_permitted");
  });

  it.each([
    ["23505", "conflict"],
    ["22P02", "invalid_input"],
    ["XX000", "uncaught"],
  ])("keeps SQLSTATE %s as safe code %s without returning database detail", async (sqlstate, expectedCode) => {
    h.dbError = { code: sqlstate, message: "private schema/table/constraint detail" };
    const wrapped = wrapTool(getProductDetail) as unknown as WrappedTool;
    const result = await wrapped.handler({ product_id: "00000000-0000-4000-8000-000000000001" }, ctx);
    const text = (result as any).content[0].text as string;

    expect(text).toMatch(new RegExp(`^\\[${expectedCode}\\] admin_get_product_detail: .+ — .+`));
    expect(text).not.toContain("private schema/table/constraint detail");
    expect((result as any).structuredContent.error.code).toBe(expectedCode);
  });
});
