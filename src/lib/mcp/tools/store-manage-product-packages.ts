import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireStaff, guardStaffError, STORE_ROLES } from "./_staff";
import { errorResult, jsonResult, supabaseForUser, supabaseServiceRole } from "./_admin";
import {
  confirmVariantPackages,
  previewVariantPackages,
  StaffAccessError,
  type VariantPackageAction,
} from "@/lib/store/product-authority.server";
import { classifyToolError } from "../_telemetry";

/**
 * 021 T044 / FR-029 — link or unlink a package on named variants of one product. Owner decision 2026-10-19: this sets
 * product_variants.package_id. The product authority owns the diff hash, the stale refusal and the single durable audit
 * row (one database transaction). This tool writes nothing itself.
 */
const REFUSALS: Record<string, string> = {
  "stale_preview": "The product changed after the preview. Preview again for a new diff_hash.",
  "not_owned": "Every variant and the package must belong to this product.",
  "requires_package": "This product requires a package on every variant, so a variant cannot be unlinked from its package.",
  "not_found": "Product not found.",
  "no_variants": "Name at least one variant of this product.",
};

function safeDatabaseError(operation: string, error: unknown) {
  const postgresCode = String((error as { code?: unknown } | null)?.code ?? "");
  const mapped = classifyToolError({ code: postgresCode, message: `Could not ${operation}.` });
  const hint = mapped.hint ?? "Retry once; if it repeats, ask a store admin to check this operation.";
  return errorResult(`store_manage_product_packages: ${mapped.message} — ${hint}`, mapped.code);
}

export default defineTool({
  name: "store_manage_product_packages",
  title: "Store: link or unlink a package on product variants",
  description:
    "Staff only. action=list shows the product's packages and each variant's current package. action=link sets the package on the named variants (variant_ids) to one package of this product (package_id). action=unlink clears the package on the named variants; it is refused for a product that requires a package. Changes use the preview/confirm protocol: call without confirm for the diff and diff_hash, then call with confirm=true and that diff_hash. Each change writes one audit row.",
  inputSchema: {
    product_id: z.string().uuid(),
    action: z.enum(["list", "link", "unlink"]),
    variant_ids: z.array(z.string().uuid()).min(1).max(100).optional(),
    package_id: z.string().uuid().optional(),
    confirm: z.boolean().default(false),
    diff_hash: z.string().min(16).max(128).optional(),
  },
  annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
  handler: async (input, ctx) => {
    const guard = await requireStaff(ctx, STORE_ROLES);
    if (!guard.ok) return guardStaffError(guard);
    const sb = supabaseServiceRole() as any;

    const { data: product, error: productError } = await sb
      .from("products")
      .select("id, title, requires_package")
      .eq("id", input.product_id)
      .maybeSingle();
    if (productError) return safeDatabaseError("read the product", productError);
    if (!product) return errorResult("Product not found.", "not_found");

    if (input.action === "list") {
      const { data: packages, error: packagesError } = await sb
        .from("product_packages")
        .select("id, code, title")
        .eq("product_id", input.product_id)
        .order("code", { ascending: true });
      if (packagesError) return safeDatabaseError("read product packages", packagesError);
      const { data: variants, error: variantsError } = await sb
        .from("product_variants")
        .select("id, package_id, size, color")
        .eq("product_id", input.product_id)
        .order("id", { ascending: true });
      if (variantsError) return safeDatabaseError("read product variants", variantsError);
      return jsonResult(
        { product_id: input.product_id, requires_package: product.requires_package === true, packages: packages ?? [], variants: variants ?? [] },
        "product_packages",
      );
    }

    if (!input.variant_ids) return errorResult("variant_ids is required.", "missing_variant_ids");
    if (input.action === "link" && !input.package_id) {
      return errorResult("package_id is required to link a package.", "missing_package_id");
    }
    const action: VariantPackageAction = input.action;
    const change: Record<string, unknown> =
      action === "link" ? { variant_ids: input.variant_ids, package_id: input.package_id } : { variant_ids: input.variant_ids };
    const authority = { supabase: supabaseForUser(ctx), userId: guard.userId };

    try {
      if (!input.confirm) {
        const preview = await previewVariantPackages({ productId: input.product_id, action, change }, authority);
        return jsonResult(
          {
            mode: "preview",
            product_id: input.product_id,
            action,
            diff: preview.diff,
            diff_hash: preview.diffHash,
            confirmation_required: true,
          },
          "product_packages",
        );
      }
      if (!input.diff_hash) {
        return errorResult("confirm=true needs the diff_hash from the preview. Call without confirm first.", "diff_hash_required");
      }
      const applied = await confirmVariantPackages(
        { productId: input.product_id, action, change, diffHash: input.diff_hash },
        authority,
      );
      return jsonResult(
        { product_id: input.product_id, action, changed: applied.changed, audit_id: applied.audit_id },
        "product_packages",
      );
    } catch (error) {
      if (error instanceof StaffAccessError) return errorResult("Staff access required for this product.", "forbidden");
      const message = error instanceof Error ? error.message : "";
      if (message in REFUSALS) {
        return errorResult(`store_manage_product_packages: ${REFUSALS[message]} — Refresh the product and request a new preview if needed.`, message);
      }
      const databaseError = error as { code?: unknown; constraint?: unknown } | null;
      if (
        databaseError?.code === "23505" &&
        databaseError.constraint === "product_variants_package_size_color_unique"
      ) {
        return errorResult(
          "store_manage_product_packages: This package already has a variant with the same size and color. — Choose a different package, size or color.",
          "package_slot_taken",
        );
      }
      return safeDatabaseError("update package assignments", error);
    }
  },
});
