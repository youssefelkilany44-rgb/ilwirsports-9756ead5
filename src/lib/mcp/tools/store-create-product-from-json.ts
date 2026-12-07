import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireStaff, guardStaffError, STORE_ROLES } from "./_staff";
import { errorResult, jsonResult, supabaseServiceRole } from "./_admin";
import { withAuditOutcome } from "./_safe-store-error";
import {
  ALLOWED_STORE_CURRENCIES,
  deliveryMethodSchema,
  fulfillmentTypeSchema,
  inventoryPolicySchema,
  paymentPolicySchema,
  productKindSchema,
} from "@/lib/store-product-schema";
import { normalizeSku } from "@/lib/store-product-editor";
import { classifyToolError } from "../_telemetry";
import {
  contractToProductFields,
  describeProductContract,
  formatProductContractErrors,
  parseProductCreateInput,
  faqField,
  pillarsField,
  quantityBreaksField,
  descriptionI18nField,
  faqI18nField,
  pillarsI18nField,
} from "@/lib/store/product-contract";

function safeDatabaseError(operation: string, error: unknown) {
  const postgresCode = String((error as { code?: unknown } | null)?.code ?? "");
  const mapped = classifyToolError({ code: postgresCode, message: `Could not ${operation}.` });
  const hint = mapped.hint ?? "Retry once; if it repeats, ask a store admin to check this operation.";
  return errorResult(`store_create_product_from_json: ${mapped.message} — ${hint}`, mapped.code);
}

/**
 * Spec 016 FR-016-20 — create a product DRAFT from one JSON object. Never
 * publishes (AGENTS.md: drafts never auto-publish): visibility is forced off by
 * the product authority's createProductDraft. Publishing stays with
 * store_publish_product_with_confirmation.
 */
export function slugifyProductTitle(title: string): string {
  const base = title
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/g, "");
  return base || "product";
}

/** ILWIR-owned media: the project's Supabase storage or the brand origin. */
export function isOwnedMediaUrl(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    if (host === "ilwirsports.app" || host.endsWith(".ilwirsports.app")) return true;
    const supa = process.env.SUPABASE_URL ? new URL(process.env.SUPABASE_URL).hostname.toLowerCase() : null;
    return !!supa && host === supa && new URL(url).pathname.startsWith("/storage/v1/object/public/");
  } catch {
    return false;
  }
}

const httpsUrl = z
  .string()
  .url()
  .max(2048)
  .refine((u) => /^https:\/\//i.test(u), "Image URLs must be https://");

export default defineTool({
  name: "store_create_product_from_json",
  title: "Create a product draft from JSON",
  description:
    "Staff only (admin/super_admin/store_manager). Creates an INACTIVE product draft (is_active=false, status=draft, catalog_visible=false) from one JSON product: title, description, price_cents, currency (default MYR), kind, images [{url, alt}], variants [{name or size, color?, sku?, stock?, price_cents?}]. Never publishes. Images already in ILWIR storage are attached; any other image URL is returned as pending_media to attach via attach_product_media_with_confirmation (rights + rehost). Next step: review, then store_publish_product_with_confirmation. Never invent prices, stock, images or identifiers — omit what the owner did not provide. dry_run=true returns the would-be draft without writing. Optional capability atoms fulfillment_type, inventory_policy, delivery_method and payment_policy take the same values as store_create_product_draft; omit them to keep the kind default. " +
    describeProductContract(),
  inputSchema: {
    product: z
      .object({
        title: z.string().trim().min(1).max(150),
        slug: z
          .string()
          .trim()
          .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "slug must be lowercase-kebab-case")
          .max(120)
          .optional(),
        description: z.string().trim().max(5000).optional(),
        price_cents: z.number().int().min(0),
        currency: z
          .string()
          .trim()
          .toUpperCase()
          .refine((c) => (ALLOWED_STORE_CURRENCIES as readonly string[]).includes(c), {
            message: `Allowed currencies: ${ALLOWED_STORE_CURRENCIES.join(", ")}`,
          })
          .default("MYR"),
        kind: productKindSchema.default("physical"),
        billing_model: z.enum(["one_time", "free"]).optional(),
        // C2-07 follow-up: the same shared enums as store_create_product_draft. Omit to keep the kind default.
        fulfillment_type: fulfillmentTypeSchema.optional(),
        inventory_policy: inventoryPolicySchema.optional(),
        delivery_method: deliveryMethodSchema.optional(),
        payment_policy: paymentPolicySchema.optional(),
        external_url: z.string().url().max(2048).optional(),
        // Full-page create (Phase 1): the same shared zod objects the strict
        // contract validates with, so the MCP surface cannot drift from it.
        faq: faqField,
        pillars: pillarsField,
        quantity_breaks: quantityBreaksField,
        description_i18n: descriptionI18nField,
        faq_i18n: faqI18nField,
        pillars_i18n: pillarsI18nField,
        metadata: z
          .object({ power_up: z.object({ multiplier: z.number(), duration_hours: z.number().int() }) })
          .optional(),
        images: z
          .array(z.object({ url: httpsUrl, alt: z.string().trim().min(1).max(180) }))
          .max(20)
          .default([]),
        variants: z
          .array(
            z
              .object({
                name: z.string().trim().min(1).max(60).optional(),
                size: z.string().trim().min(1).max(60).optional(),
                color: z.string().trim().min(1).max(60).optional(),
                sku: z.string().trim().max(80).optional(),
                stock: z.number().int().min(0).max(100000).optional(),
                price_cents: z.number().int().min(0).optional(),
              })
              .refine((v) => v.name || v.size, "Each variant needs a name or size"),
          )
          .max(100)
          .default([]),
      })
      .strict(),
    dry_run: z.boolean().default(false),
    trace_id: z.string().max(128).optional().nullable(),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  handler: async ({ product, dry_run, trace_id }, ctx) => {
    const guard = await requireStaff(ctx, STORE_ROLES);
    if (!guard.ok) return guardStaffError(guard);
    const sb = supabaseServiceRole() as any;

    // Resolve a free slug — never overwrite another product's URL.
    const wanted = product.slug ?? slugifyProductTitle(product.title);
    const { data: taken, error: slugErr } = await sb
      .from("products")
      .select("slug")
      .like("slug", `${wanted}%`);
    if (slugErr) return safeDatabaseError("check the product URL slug", slugErr);
    const takenSet = new Set(((taken ?? []) as Array<{ slug: string }>).map((r) => r.slug));
    let slug = wanted;
    for (let n = 2; takenSet.has(slug); n++) slug = `${wanted}-${n}`;

    // Parse with the T101 contract so every field is either persisted or
    // refused by name — nothing is silently dropped. `metadata.power_up` is the
    // persisted shape; the contract takes it as `power_up`.
    const powerUp = product.metadata?.power_up;
    const parsed = parseProductCreateInput({
      product_kind: product.kind,
      billing_model: product.billing_model,
      title: product.title,
      slug,
      description: product.description,
      price_cents: product.price_cents,
      currency: product.currency,
      ...(product.external_url !== undefined ? { external_url: product.external_url } : {}),
      ...(powerUp !== undefined ? { power_up: powerUp } : {}),
      // Only supplied atoms are forwarded, so an omitted atom still means "kind default".
      ...(product.fulfillment_type !== undefined ? { fulfillment_type: product.fulfillment_type } : {}),
      ...(product.inventory_policy !== undefined ? { inventory_policy: product.inventory_policy } : {}),
      ...(product.delivery_method !== undefined ? { delivery_method: product.delivery_method } : {}),
      ...(product.payment_policy !== undefined ? { payment_policy: product.payment_policy } : {}),
      ...(product.faq !== undefined ? { faq: product.faq } : {}),
      ...(product.pillars !== undefined ? { pillars: product.pillars } : {}),
      ...(product.quantity_breaks !== undefined ? { quantity_breaks: product.quantity_breaks } : {}),
      ...(product.description_i18n !== undefined ? { description_i18n: product.description_i18n } : {}),
      ...(product.faq_i18n !== undefined ? { faq_i18n: product.faq_i18n } : {}),
      ...(product.pillars_i18n !== undefined ? { pillars_i18n: product.pillars_i18n } : {}),
    });
    if (!parsed.ok) return errorResult(formatProductContractErrors(parsed.errors), "invalid_product");
    const fields = contractToProductFields(parsed.value);
    const variants = product.variants.map((v, i) => ({
      size: v.size ?? v.name ?? null,
      color: v.color ?? null,
      sku: normalizeSku(v.sku),
      stock: v.stock ?? 0,
      price_cents: v.price_cents ?? null,
      sort: i,
    }));
    // Only ILWIR-owned media is attached directly. Third-party URLs must go
    // through attach_product_media_with_confirmation (rights check + rehost).
    const owned = product.images.filter((img) => isOwnedMediaUrl(img.url));
    const pendingMedia = product.images.filter((img) => !isOwnedMediaUrl(img.url));
    const images = owned.map((img, i) => ({ url: img.url, alt: img.alt, position: i }));
    const visibility = { is_active: false, status: "draft", catalog_visible: false };

    // Spec 017 FR-017-13 (D-020): check SKUs BEFORE creating anything. A
    // duplicate used to be refused only after the product row existed, leaving
    // a variant-less product behind.
    const skus = variants
      .map((v: any) => (typeof v?.sku === "string" ? v.sku.trim() : ""))
      .filter((s: string) => s.length > 0);
    const dupInBatch = skus.find((s: string, i: number) => skus.indexOf(s) !== i);
    if (dupInBatch) {
      return errorResult(`Duplicate SKU in this product: ${dupInBatch}. Each variant needs its own SKU (or leave it blank).`, "duplicate_sku");
    }
    if (skus.length) {
      const { data: taken, error: skuReadError } = await sb.from("product_variants").select("sku").in("sku", skus).limit(5);
      if (skuReadError) return safeDatabaseError("check variant SKU availability", skuReadError);
      if (taken && taken.length) {
        return errorResult(
          `SKU already used by another product: ${taken.map((t: any) => t.sku).join(", ")}. Change it or leave it blank.`,
          "duplicate_sku",
        );
      }
    }

    if (dry_run) {
      return jsonResult(
        {
          dry_run: true,
          would_create: { ...fields, ...visibility, images, variants },
          pending_media: pendingMedia,
        },
        "product_draft",
      );
    }

    const { createProductDraft } = await import("@/lib/store/product-authority.server");
    let row: Record<string, any>;
    try {
      row = (await createProductDraft(fields, {
        supabase: sb as never,
        userId: guard.userId,
      })) as Record<string, any>;
    } catch (e) {
      return safeDatabaseError("create the product draft", e);
    }
    const productId = row?.id as string;
    const warnings: string[] = [];

    if (images.length) {
      const { error } = await sb
        .from("product_images")
        .insert(images.map((img) => ({ ...img, product_id: productId })));
      if (error) warnings.push("Images could not be saved; attach them with attach_product_media_with_confirmation.");
    }
    if (variants.length) {
      const { setVariants } = await import("@/lib/store/product-authority.server");
      try {
        await setVariants({ productId, variants }, { supabase: sb as never, userId: guard.userId });
      } catch (e) {
        // Spec 017 D-020: never leave a half-created product. Roll the draft
        // back (it is inactive and has no orders) and report the real error.
        await sb.from("product_images").delete().eq("product_id", productId);
        await sb.from("products").delete().eq("id", productId);
        return safeDatabaseError("save product variants; the inactive draft was rolled back", e);
      }
    }

    await sb.from("store_audit_log").insert({
      actor: guard.userId,
      action: "mcp.store_create_product_from_json",
      entity: "products",
      entity_id: productId,
      after: {
        via: "mcp",
        ...fields,
        ...visibility,
        image_count: images.length,
        pending_media_count: pendingMedia.length,
        variant_count: variants.length,
        trace_id: trace_id ?? null,
      },
    });

    return jsonResult(
      withAuditOutcome(row, {
        product_id: productId,
        slug: row?.slug ?? slug,
        is_active: false,
        status: "draft",
        catalog_visible: false,
        image_count: images.length,
        variant_count: variants.length,
        pending_media: pendingMedia,
        warnings,
        next_step: pendingMedia.length
          ? "Attach each pending_media image with attach_product_media_with_confirmation (rights + rehost), review the draft, then publish with store_publish_product_with_confirmation."
          : "Review the draft, then publish with store_publish_product_with_confirmation.",
      }),
      "product_draft",
    );
  },
});
