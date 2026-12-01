import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireStaff, guardStaffError, STORE_ROLES } from "./_staff";
import { errorResult, jsonResult, supabaseServiceRole } from "./_admin";
import { validateProductCatalogTruth } from "@/lib/store-product-truth";
import { refuseKindChangeIfOrdered } from "@/lib/product-lifecycle";
import { productKindSchema } from "@/lib/store-product-schema";
import { brandedUrl } from "@/lib/routes";
import { classifyToolError } from "../_telemetry";
import { logAdminMutation } from "./_admin-audit";
import { withAuditOutcome } from "./_safe-store-error";
import {
  fingerprintConfirmState,
  issueConfirmToken,
  redeemConfirmTokens,
  verifyConfirmToken,
} from "./_confirm-token";

const TOOL_NAME = "store_update_live_product";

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
    "Staff only (admin/super_admin/store_manager). Edits a product's title, description, price, compare-at price, kind or SEO fields (seo_title, seo_description, seo_keywords). If the product is live, the merged result must still pass catalog truth (title, slug, 40+ char description, price > 0, image) or the edit is refused with the reasons. A live product's price, title, description or SEO text is previewed first and applied only with the returned confirm_token; drafts apply directly. Kind can't change once the product has orders. Never changes visibility. Use dry_run=true to preview without a token. Never invent prices or claims — only send values the owner gave.",
  inputSchema: {
    product_id: z.string().uuid(),
    patch: z
      .object({
        title: z.string().trim().min(1).max(150).optional(),
        subtitle: z.string().trim().max(240).nullable().optional(),
        description: z.string().trim().max(5000).nullable().optional(),
        price_cents: z.number().int().min(0).optional(),
        compare_at_price_cents: z.number().int().min(0).nullable().optional(),
        product_kind: productKindSchema.optional(),
        preorder: z.boolean().optional(),
        weight_g: z.number().int().min(0).max(100_000).nullable().optional(),
        length_cm: z.number().min(0).max(500).nullable().optional(),
        width_cm: z.number().min(0).max(500).nullable().optional(),
        height_cm: z.number().min(0).max(500).nullable().optional(),
        inventory_policy: z.enum(["deny", "continue"]).optional(),
        collection_id: z.string().uuid().nullable().optional(),
        seo_title: z.string().trim().max(70).nullable().optional(),
        seo_description: z.string().trim().max(170).nullable().optional(),
        seo_keywords: z.array(z.string().trim().min(1).max(60)).max(20).nullable().optional(),
      })
      .strict()
      .refine((p) => Object.keys(p).length > 0, "patch must not be empty"),
    dry_run: z.boolean().default(false),
    // m10: a price change on a live product needs a reason and a confirm_token from the preview.
    reason: z.string().trim().min(8, "reason must be at least 8 characters").max(500).optional(),
    confirm_token: z.string().max(512).optional(),
    trace_id: z.string().max(128).optional().nullable(),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: async ({ product_id, patch, dry_run, reason, confirm_token, trace_id }, ctx) => {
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
    for (const k of [
      "title",
      "subtitle",
      "description",
      "price_cents",
      "compare_at_price_cents",
      "product_kind",
      "preorder",
      "weight_g",
      "length_cm",
      "width_cm",
      "height_cm",
      "inventory_policy",
      "collection_id",
    ] as const) {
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

    const priceChanged = isLive && patch.price_cents !== undefined && patch.price_cents !== before.price_cents;

    // Spec 025 S015 (owner decision): a live product's title, description and SEO
    // text are customer-facing catalog truth — the search result and share card
    // read them. They need the same preview-then-confirm step as price.
    const nextMeta = (columns.metadata ?? before.metadata ?? {}) as Record<string, unknown>;
    const textBefore = {
      title: before.title ?? null,
      description: before.description ?? null,
      seo_title: before.metadata?.seo_title ?? null,
      seo_description: before.metadata?.seo_description ?? null,
      seo_keywords: before.metadata?.seo_keywords ?? null,
    };
    const textAfter = {
      title: ("title" in columns ? columns.title : before.title) ?? null,
      description: ("description" in columns ? columns.description : before.description) ?? null,
      seo_title: nextMeta.seo_title ?? null,
      seo_description: nextMeta.seo_description ?? null,
      seo_keywords: nextMeta.seo_keywords ?? null,
    };
    const textChanged = isLive && JSON.stringify(textBefore) !== JSON.stringify(textAfter);
    const needsConfirmation = priceChanged || textChanged;

    const liveEditFingerprint = needsConfirmation
      ? fingerprintConfirmState({
          op: "live_edit",
          product_id,
          price: priceChanged ? { from: before.price_cents, to: patch.price_cents } : null,
          text: textChanged ? { from: textBefore, to: textAfter } : null,
        })
      : "";

    if (needsConfirmation) {
      if (priceChanged && (!reason || reason.trim().length < 8)) {
        return errorResult("A reason of at least 8 characters is required to change the price of a live product.", "reason_required");
      }
      if (!confirm_token) {
        let token: string;
        try {
          token = issueConfirmToken({
            actorId: guard.userId,
            tool: TOOL_NAME,
            target: product_id,
            fingerprint: liveEditFingerprint,
          });
        } catch {
          return errorResult("Live edit preview unavailable: confirm signing is not configured.", "confirm_unavailable");
        }
        return jsonResult(
          {
            confirmation_required: true,
            confirm_token: token,
            product_id,
            is_live: true,
            would_change: diff,
            public_url: publicUrl,
            next_action: priceChanged
              ? "Show the old and new price to the owner. Call again with the same patch, reason and confirm_token to apply."
              : "Show the old and new text to the owner. Call again with the same patch and confirm_token to apply.",
          },
          "live_product_edit",
        );
      }
      let verified: ReturnType<typeof verifyConfirmToken>;
      try {
        verified = verifyConfirmToken({
          token: confirm_token,
          actorId: guard.userId,
          tool: TOOL_NAME,
          target: product_id,
          fingerprint: liveEditFingerprint,
        });
      } catch {
        return errorResult("Live edit confirm unavailable: confirm signing is not configured.", "confirm_unavailable");
      }
      if (!verified.ok) {
        return errorResult(
          `Live edit refused (${verified.code}). Request a fresh preview first.`,
          verified.code,
        );
      }
    }

    if (dry_run) {
      return jsonResult(
        { dry_run: true, product_id, is_live: isLive, would_change: diff, public_url: publicUrl },
        "live_product_edit",
      );
    }

    // Spend the confirm token (single use) immediately before the write.
    if (needsConfirmation && confirm_token) {
      const redeemed = await redeemConfirmTokens(sb, {
        actorId: guard.userId,
        tool: TOOL_NAME,
        entries: [{ token: confirm_token, target: product_id, fingerprint: liveEditFingerprint }],
      });
      if (!redeemed.ok) {
        return errorResult(
          `Live edit refused (${redeemed.code}). Request a fresh preview first.`,
          redeemed.code,
        );
      }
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
    if (priceChanged) {
      try {
        await logAdminMutation(sb, guard.userId, "store.live_price_change", {
          tool: "store_update_live_product",
          table: "products",
          traceId: trace_id ?? null,
          rows: [{ id: product_id }],
          rowCount: 1,
          extra: { reason: reason?.trim(), from_price_cents: before.price_cents, to_price_cents: patch.price_cents },
        });
      } catch {
        return errorResult(
          "Live price changed, but the required audit record failed. Do not retry blindly.",
          "audit_failed_after_write",
        );
      }
    }
    return jsonResult(
      withAuditOutcome(row, {
        product_id,
        is_live: isLive,
        changed_fields: Object.keys(columns),
        public_url: publicUrl,
        product: {
          id: row?.id ?? product_id,
          title: row?.title ?? null,
          price_cents: row?.price_cents ?? null,
        },
      }),
      "live_product_edit",
    );
  },
});
