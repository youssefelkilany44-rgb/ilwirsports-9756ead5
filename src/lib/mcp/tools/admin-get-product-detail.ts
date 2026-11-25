import { defineTool } from "@lovable.dev/mcp-js";
import { supabaseServiceRole } from "./_admin";
import { requireStaff, STORE_ROLES } from "./_staff";
import {
  productDetailFailure,
  productDetailInputSchema,
  productDetailResult,
  productDetailSchema,
} from "../product-detail-contracts.server";
import { ProductDetailReadError, readMerchantProductDetail } from "../product-detail-read.server";

export default defineTool({
  name: "admin_get_product_detail",
  title: "Admin: get product detail",
  description:
    "Store staff only. Read explicit product fields, SEO/FAQ, complete variants and images, and the existing diagnostic readiness signals for one product. Up to 1,000 variants and 1,000 images within a 256 KiB detail bound; incomplete evidence is unavailable. Digital readiness checks the current asset row, not file delivery. Independent reads are not a transaction snapshot or publication/checkout approval.",
  inputSchema: productDetailInputSchema.shape,
  outputSchema: { detail: productDetailSchema },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (input, ctx) => {
    let guard: Awaited<ReturnType<typeof requireStaff>>;
    try {
      guard = await requireStaff(ctx, STORE_ROLES);
    } catch {
      return productDetailFailure("role_check_failed");
    }
    if (!guard.ok) return productDetailFailure(guard.code);
    const parsed = productDetailInputSchema.safeParse(input);
    if (!parsed.success) return productDetailFailure("invalid_input");
    try {
      const detail = await readMerchantProductDetail(supabaseServiceRole(), parsed.data.product_id);
      if (detail === null) return productDetailFailure("not_found");
      return productDetailResult(detail, parsed.data.product_id);
    } catch (error) {
      return productDetailFailure(
        error instanceof ProductDetailReadError ? error.code : "read_failed",
      );
    }
  },
});
