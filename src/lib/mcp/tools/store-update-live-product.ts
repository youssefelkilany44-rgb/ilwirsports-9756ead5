import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireStaff, guardStaffError, STORE_ROLES } from "./_staff";
import { errorResult, jsonResult, supabaseServiceRole } from "./_admin";
import { validateProductCatalogTruth } from "@/lib/store-product-truth";
import { refuseKindChangeIfOrdered } from "@/lib/product-lifecycle";
import { productKindSchema } from "@/lib/store-product-schema";
import { brandedUrl } from "@/lib/routes";
import { classifyToolError } from "../_telemetry";

/**
 * Spec 016 FR-016-20 — edit a PUBLISHED product from the MCP connector with
 * catalog-truth validation. Unlike store_update_product_draft (any column, no
 * truth check), this tool takes a closed field list, refuses a kind change on
 * an ordered product, and refuses any edit that would leave a live product
 * failing validateProductCatalogTruth. Visibility is never touched here.
 */
const SEO_KEYS = ["seo_title", "seo_description", "seo_keywords"] as const;

function safeDatabaseError(operation: string, error: unknown) {
  const postgresCode = String((error as { code?: unknown } | null)?.code ?? "");
  const mapped = classifyToolError({ code: postgresCode, message: `Could not ${operation}.` });
  const hint = mapped.hint ?? "Retry once; if it repeats, ask a store admin to check this operation.";
  return errorResult(`store_update_live_product: ${mapped.message} — ${hint}`, mapped.code);
}

async function countOrderLines(sb: any, productId: string): Promise<number> {
  const { data: variants, error: vErr } = await sb
    .from("product_variants")
    .select("id")
    .eq("product_id", productId);
  if (vErr) throw Object.assign(new Error("Could not read product variants."), { code: vErr.code });
  const ids = ((variants ?? []) as Array<{ id: string }>).map((v) => v.id);
  if (!ids.length) return 0;
  const { count, error } = await sb
    .from("order_items")
    .select("id", { count: "exact", head: true })
    .in("variant_id", ids);
  if (error) throw Object.assign(new Error("Could not count orders for this product."), { code: error.code });
  return count ?? 0;
}

export default defineTool({
  name: "store_update_live_product",
  title: "Edit a live (published) product safely",
  description:
    "Staff only (admin/super_admin/store_manager). Edits a product's title, description, price, compare-at price, kind or SEO fields (seo_title, seo_description, seo_keywords). If the product is live, the merged result must still pass catalog truth (title, slug, 40+ char description, price > 0, image) or the edit is refused with the reasons. Kind can't change once the product has orders. Never changes visibility. Use dry_run=true to preview. Never invent prices or claims — only send values the owner gave.",
  inputSchema: {
    product_id: z.string().uuid(),
    patch: z
      .object({
        title: z.string().trim().min(1).max(150).optional(),
        description: z.string().trim().max(5000).nullable().optional(),
        price_cents: z.number().int().min(0).optional(),
        compare_at_price_cents: z.number().int().min(0).nullable().optional(),
        product_kind: productKindSchema.optional(),
        seo_title: z.string().trim().max(70).nullable().optional(),
        seo_description: z.string().trim().max(170).nullable().optional(),
        seo_keywords: z.array(z.string().trim().min(1).max(60)).max(20).nullable().optional(),
      })
      .strict()
      .refine((p) => Object.keys(p).length > 0, "patch must not be empty"),
    dry_run: z.boolean().default(false),
    trace_id: z.string().max(128).optional().nullable(),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: async ({ product_id, patch, dry_run }, ctx) => {
    const guard = await requireStaff(ctx, STORE_ROLES);
    if (!guard.ok) return guardStaffError(guard);
    const sb = supabaseServiceRole() as any;

    const { data: before, error: readErr } = await sb
      .from("products")
      .select("*, product_images(url, alt), product_variants(size, color, stock, price_cents)")
      .eq("id", product_id)
      .maybeSingle();
    if (readErr) return safeDatabaseError("read the product", readErr);
    if (!before) return errorResult("Product not found", "not_found");

    const columns: Record<string, unknown> = {};
    for (const k of ["title", "description", "price_cents", "compare_at_price_cents", "product_kind"] as const) {
      if (patch[k] !== undefined) columns[k] = patch[k];
    }
    const seoPatch = SEO_KEYS.filter((k) => patch[k] !== undefined);
    if (seoPatch.length) {
      const metadata: Record<string, unknown> = { ...((before.metadata ?? {}) as Record<string, unknown>) };
      for (const k of seoPatch) {
        if (patch[k] === null) delete metadata[k];
        else metadata[k] = patch[k];
      }
      columns.metadata = metadata;
    }

    const nextPrice = (columns.price_cents ?? before.price_cents) as number;
    const nextCompare = (
      "compare_at_price_cents" in columns ? columns.compare_at_price_cents : before.compare_at_price_cents
    ) as number | null;
    if (nextCompare != null && nextCompare <= nextPrice) {
      return errorResult(
        "Compare-at price must be higher than the selling price (or cleared) — otherwise the 'sale' is not real.",
        "invalid_compare_at",
      );
    }

    if (columns.product_kind !== undefined && columns.product_kind !== before.product_kind) {
      let orderLineCount: number;
      try {
        orderLineCount = await countOrderLines(sb, product_id);
      } catch (e) {
        return safeDatabaseError("check whether the product has orders", e);
      }
      const kindGate = refuseKindChangeIfOrdered({
        beforeKind: before.product_kind,
        nextKind: columns.product_kind as string,
        orderLineCount,
      });
      if (!kindGate.ok) return errorResult(kindGate.message, kindGate.code);
    }

    const isLive = before.is_active === true;
    if (isLive) {
      const truth = validateProductCatalogTruth({
        ...before,
        ...columns,
        product_images: before.product_images ?? [],
        product_variants: before.product_variants ?? [],
      });
      if (!truth.ok) {
        return {
          ...errorResult(
            `This product is live, so the edit would break catalog truth: ${truth.errors.join(" ")}`,
            "catalog_truth_failed",
          ),
          structuredContent: {
            error: { code: "catalog_truth_failed", message: "Edit refused", reasons: truth.errors },
          },
        };
      }
    }

    const publicUrl = brandedUrl(`/product/${before.slug}`);
    const diff = Object.fromEntries(
      Object.keys(columns).map((k) => [k, { from: (before as any)[k] ?? null, to: columns[k] }]),
    );
    if (dry_run) {
      return jsonResult(
        { dry_run: true, product_id, is_live: isLive, would_change: diff, public_url: publicUrl },
        "live_product_edit",
      );
    }

    const { updateProductDraft } = await import("@/lib/store/product-authority.server");
    let row: Record<string, unknown>;
    try {
      row = (await updateProductDraft({ id: product_id, ...columns }, {
        supabase: sb as never,
        userId: guard.userId,
      })) as Record<string, unknown>;
    } catch (e) {
      return safeDatabaseError("update the live product", e);
    }
    return jsonResult(
      {
        product_id,
        is_live: isLive,
        changed_fields: Object.keys(columns),
        public_url: publicUrl,
        product: { id: row?.id ?? product_id, title: row?.title ?? null, price_cents: row?.price_cents ?? null },
      },
      "live_product_edit",
    );
  },
});
