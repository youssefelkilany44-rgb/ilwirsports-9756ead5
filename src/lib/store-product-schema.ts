/**
 * Input schema for product create/update (upsertProduct). Extracted to a
 * pure module (no server-only imports) so it can be unit-tested directly and
 * reused by any product-add path — manual admin, MCP, or importer.
 *
 * The non-obvious guards this locks:
 *  - price_cents is a non-negative integer (no floats / negative prices),
 *  - currency is exactly 3 chars (ISO 4217), defaulting to MYR,
 *  - pillars is .strict() → rejects any non-canonical pillar key,
 *  - faq <= 12 entries, spin_frames <= 72 URLs.
 */
import { z } from "zod";
import { mediaArtworkInputSchema } from "@/lib/store-media-input";
import { parseProductInputDraft } from "@/lib/product-personalization";
import {
  BILLING_MODELS,
  CATALOGUE_KINDS,
  DELIVERY_METHODS,
  FULFILLMENT_TYPES,
  INVENTORY_POLICIES,
  PAYMENT_POLICIES,
} from "@/lib/product-capabilities";

export const ALLOWED_STORE_CURRENCIES = ["MYR", "SGD", "USD"] as const;
export type AllowedStoreCurrency = (typeof ALLOWED_STORE_CURRENCIES)[number];

/**
 * Spec 015 FR-A01/FR-A02 — the closed atom sets are declared once in
 * `product-capabilities.ts` and re-used here, so the write boundary and the
 * resolver can never disagree about what a valid atom is.
 */
export const productKindSchema = z.enum(CATALOGUE_KINDS);
export const fulfillmentTypeSchema = z.enum(FULFILLMENT_TYPES);
export const billingModelSchema = z.enum(BILLING_MODELS);
export const inventoryPolicySchema = z.enum(INVENTORY_POLICIES);
export const deliveryMethodSchema = z.enum(DELIVERY_METHODS);
export const paymentPolicySchema = z.enum(PAYMENT_POLICIES);

export const productSchema = z.object({
  id: z.string().uuid().optional(),
  title: z.string().min(1).max(200),
  slug: z.string().min(1).max(120),
  description: z.string().max(5000).nullable().optional(),
  price_cents: z.number().int().min(0),
  currency: z
    .string()
    .transform((s) => s.trim().toUpperCase())
    .refine(
      (c): c is AllowedStoreCurrency => (ALLOWED_STORE_CURRENCIES as readonly string[]).includes(c),
      { message: `Invalid currency. Allowed currencies: ${ALLOWED_STORE_CURRENCIES.join(", ")}` },
    )
    .default("MYR"),
  is_active: z.boolean().optional(),
  product_kind: productKindSchema.optional(),
  // ── Spec 015 capability overrides (FR-A02) ────────────────────────────────
  // Nullable and optional: an omitted/`null` atom means "use the kind default",
  // which is what keeps all pre-015 rows correct with no backfill. They are
  // validated against the same closed sets the resolver reads, so a bad atom is
  // refused at the write boundary instead of being stored and refused later.
  fulfillment_type: fulfillmentTypeSchema.nullable().optional(),
  billing_model: billingModelSchema.nullable().optional(),
  inventory_policy: inventoryPolicySchema.nullable().optional(),
  delivery_method: deliveryMethodSchema.nullable().optional(),
  payment_policy: paymentPolicySchema.nullable().optional(),
  // FR-A06: the package requirement is product configuration, not a slug check.
  requires_package: z.boolean().optional(),
  // FR-C03 / FR-D02 limits.
  free_claim_limit: z.number().int().min(1).max(100).optional(),
  download_limit: z.number().int().min(1).max(100).optional(),
  // FR-A01: required iff product_kind = external_link; https only.
  external_url: z
    .string()
    .trim()
    .refine((u) => u === "" || /^https:\/\//.test(u), {
      message: "External links must be https://",
    })
    .nullable()
    .optional(),
  // Spec 014 T-014-052 — the three columns the storefront already reads but no
  // admin control could set. They MUST be declared here: upsertProduct validates
  // with `productSchema.parse(d)`, and zod strips keys it does not know, so a
  // field added to the form alone would be silently dropped before the insert.
  compare_at_price_cents: z.number().int().min(0).nullable().optional(),
  preorder: z.boolean().optional(),
  unlock_level: z.number().int().min(0).nullable().optional(),
  // Parcel defaults for marketplace export (TikTok Shop / Shopee). Nullable:
  // an uncaptured weight is refused at export, never guessed. Variants carry
  // their own nullable overrides through upsertVariant.
  weight_g: z.number().int().positive().nullable().optional(),
  length_cm: z.number().int().positive().nullable().optional(),
  width_cm: z.number().int().positive().nullable().optional(),
  height_cm: z.number().int().positive().nullable().optional(),
  validation_intent: z.enum(["edit", "publish", "stage_publish"]).optional(),
  club_id: z.string().uuid().nullable().optional(),
  collection_id: z.string().uuid().nullable().optional(),
  spin_frames: z.array(z.string().url()).max(72).nullable().optional(),
  video_url: z.string().url().nullable().optional(),
  video_poster_url: z.string().url().nullable().optional(),
  thumb_url: mediaArtworkInputSchema.optional(),
  video_aspect: z.number().positive().max(10).nullable().optional(),
  video_width: z.number().int().positive().max(8192).nullable().optional(),
  video_height: z.number().int().positive().max(8192).nullable().optional(),
  primary_media: z.enum(["image", "video"]).optional(),
  metadata: z.record(z.any()).nullable().optional(),
  faq: z
    .array(z.object({ q: z.string().min(1).max(300), a: z.string().min(1).max(1200) }))
    .max(12)
    .nullable()
    .optional(),
  pillars: z
    .object({
      iman: z.string().max(400).nullable().optional(),
      leadership: z.string().max(400).nullable().optional(),
      workrate: z.string().max(400).nullable().optional(),
      ikhlas: z.string().max(400).nullable().optional(),
      respect: z.string().max(400).nullable().optional(),
    })
    .strict() // reject non-canonical pillar keys (server-side guarantee)
    .nullable()
    .optional(),
});

export type ProductInput = z.infer<typeof productSchema>;

/**
 * 021 T040 / FR-022..024 — the only fields an MCP draft patch may set. It is the shared product schema
 * minus identity, the is_active flag and validation intent (publish and unpublish own those), plus the
 * two schedule instants and the customer input configuration. `.strict()` refuses unknown keys, so an
 * unrestricted record can never reach the authority. Null clears a nullable field.
 */
export const draftPatchSchema = productSchema
  .partial()
  .omit({ id: true, is_active: true, validation_intent: true })
  .extend({
    customer_input_schema: z
      .unknown()
      .nullable()
      .optional()
      .superRefine((value, ctx) => {
        if (value == null) return;
        try {
          parseProductInputDraft(value);
        } catch (error) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `customer_input_schema is invalid: ${error instanceof Error ? error.message : "unknown error"}`,
          });
        }
      }),
    publish_at: z.string().datetime().nullable().optional(),
    early_access_until: z.string().datetime().nullable().optional(),
  })
  .strict();

export type DraftPatch = z.infer<typeof draftPatchSchema>;
