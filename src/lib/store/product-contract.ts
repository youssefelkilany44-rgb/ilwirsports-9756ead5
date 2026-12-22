/**
 * Spec 019 FR-019-01 / T101 — the product create contract.
 *
 * One closed shape per `product_kind` (the CONTRACT_KINDS list: the four
 * original kinds plus bundle, preorder, service_event and gift_card from
 * store future-proof Phase 2), each crossed with `billing_model` (free |
 * one_time). Every create path (MCP draft tool, MCP JSON tool) parses with
 * this before calling the product authority, so a field is either accepted
 * and persisted or refused with its name — never silently dropped.
 *
 * Rules (data-model.md "Product contract"):
 *  - `subscription` is not a product: refused with SUBSCRIPTION_REFUSAL.
 *  - free → price 0 and no compare-at price. A free line with no price is 0.
 *  - one_time → an explicit price.
 *  - external_link → `external_url` required, https only.
 *  - power_up → `power_up.multiplier` 1.1–5 and `power_up.duration_hours` 1–720.
 *  - Each kind is `.strict()`: a field that does not belong to the kind
 *    (e.g. `external_url` on a physical product) is refused by name.
 *
 * Draft-stage only: images, variants and digital assets are attached by their
 * own authority calls and are checked by publish readiness, not here.
 */
import { z } from "zod";
import {
  ALLOWED_STORE_CURRENCIES,
  deliveryMethodSchema,
  fulfillmentTypeSchema,
  inventoryPolicySchema,
  paymentPolicySchema,
} from "@/lib/store-product-schema";

export const SUBSCRIPTION_REFUSAL =
  "Subscriptions are not products — manage memberships in /admin/memberships.";

export const CONTRACT_KINDS = [
  "physical",
  "digital_download",
  "external_link",
  "power_up",
  "bundle",
  "preorder",
  "service_event",
  "gift_card",
] as const;
export const CONTRACT_BILLING_MODELS = ["free", "one_time"] as const;
export type ContractKind = (typeof CONTRACT_KINDS)[number];
export type ContractBillingModel = (typeof CONTRACT_BILLING_MODELS)[number];

export const POWER_UP_LIMITS = {
  multiplier: { min: 1.1, max: 5 },
  duration_hours: { min: 1, max: 720 },
} as const;

/** Per-kind required fields, used by tool descriptions so the assistant asks only for what is missing. */
export const PRODUCT_KIND_REQUIREMENTS: Record<ContractKind, string> = {
  physical: "title, price_cents (0 if free); variants with stock and an image are added before publish",
  digital_download: "title, price_cents (0 if free); the file is attached with store_attach_digital_asset before publish",
  external_link: "title, external_url (https://), price_cents (display price, 0 if free)",
  power_up: `title, price_cents (0 if free), power_up.multiplier (${POWER_UP_LIMITS.multiplier.min}–${POWER_UP_LIMITS.multiplier.max}), power_up.duration_hours (${POWER_UP_LIMITS.duration_hours.min}–${POWER_UP_LIMITS.duration_hours.max})`,
  bundle:
    "title, price_cents (0 if free); a bundle ships and stock-gates like a physical product - link its variants with store_manage_product_packages",
  preorder:
    "title, price_cents (0 if free); ships like physical but skips the stock gate until release (inventory_policy preorder)",
  service_event:
    "title, price_cents (0 if free); no shipping, access delivered as event access (e.g. a paid session or class)",
  gift_card:
    "title, price_cents (0 if free); no shipping and no stock, delivered as an account unlock",
};

export function describeProductContract(): string {
  return [
    "billing_model: free (price 0, no compare-at) or one_time (needs price_cents). Subscriptions are refused — memberships live in /admin/memberships.",
    ...CONTRACT_KINDS.map((kind) => `${kind}: ${PRODUCT_KIND_REQUIREMENTS[kind]}.`),
    "Optional full-page fields: faq (up to 12 {q,a}), pillars ({iman, leadership, workrate, ikhlas, respect}), quantity_breaks ({tiers: >=2 unique-qty {sku, qty 1-50, badge?}}; skus must match variants added later), description_i18n / faq_i18n / pillars_i18n / benefits_i18n (maps keyed by locale: en, ms, ar, id, tr, ur, fr, zh).",
  ].join(" ");
}

const billingModelField = z
  .string({ invalid_type_error: "billing_model must be free or one_time" })
  .superRefine((value, ctx) => {
    if (value === "subscription") {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: SUBSCRIPTION_REFUSAL });
    } else if (!(CONTRACT_BILLING_MODELS as readonly string[]).includes(value)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "billing_model must be free or one_time" });
    }
  })
  .transform((value) => value as ContractBillingModel)
  .default("one_time");

const httpsUrlField = z
  .string({ required_error: "external_url is required for an external_link product" })
  .trim()
  .max(2048)
  .refine((value) => {
    try {
      const url = new URL(value);
      return url.protocol === "https:" && url.hostname.length > 0;
    } catch {
      return false;
    }
  }, "external_url must be a valid https:// URL");

const powerUpField = z
  .object(
    {
      multiplier: z
        .number({ required_error: "power_up.multiplier is required" })
        .min(POWER_UP_LIMITS.multiplier.min, `power_up.multiplier must be at least ${POWER_UP_LIMITS.multiplier.min}`)
        .max(POWER_UP_LIMITS.multiplier.max, `power_up.multiplier must be at most ${POWER_UP_LIMITS.multiplier.max}`),
      duration_hours: z
        .number({ required_error: "power_up.duration_hours is required" })
        .int("power_up.duration_hours must be a whole number of hours")
        .min(POWER_UP_LIMITS.duration_hours.min, `power_up.duration_hours must be at least ${POWER_UP_LIMITS.duration_hours.min}`)
        .max(POWER_UP_LIMITS.duration_hours.max, `power_up.duration_hours must be at most ${POWER_UP_LIMITS.duration_hours.max}`),
    },
    { required_error: "power_up {multiplier, duration_hours} is required for a power_up product" },
  )
  .strict();

/* ── Full-page create extensions (store future-proof Phase 1) ────────────
 * FAQ/pillars mirror the admin draftContentSchema limits so an MCP create
 * accepts exactly what the admin editor accepts. quantity_breaks mirrors
 * readQuantityBreakTiers (src/lib/store/quantity-breaks.ts): >=2 tiers,
 * unique qty 1-50, sku required. i18n maps mirror the public metadata
 * contract (migration 20261207190000): description_i18n {locale: string},
 * faq_i18n {locale: [{q,a}]}, pillars_i18n {locale: {pillar: string}}.
 * Locale keys are the 8 UI locales (src/lib/i18n.tsx LOCALES).
 */
export const PRODUCT_I18N_LOCALES = ["en", "ms", "ar", "id", "tr", "ur", "fr", "zh"] as const;
export const FAQ_LIMITS = { q: 300, a: 1200, max: 12 } as const;

const localeRecord = <S extends z.ZodType>(valueSchema: S, label: string) =>
  z
    .record(z.string(), valueSchema)
    .superRefine((value, ctx) => {
      for (const key of Object.keys(value)) {
        if (!(PRODUCT_I18N_LOCALES as readonly string[]).includes(key)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `${label}.${key}: locale must be one of ${PRODUCT_I18N_LOCALES.join(", ")}`,
          });
        }
      }
    });

const faqItemSchema = z
  .object({
    q: z.string().trim().min(1, "faq.q is required").max(FAQ_LIMITS.q),
    a: z.string().trim().min(1, "faq.a is required").max(FAQ_LIMITS.a),
  })
  .strict();

export const faqField = z.array(faqItemSchema).max(FAQ_LIMITS.max).optional();

export const pillarsField = z
  .object({
    iman: z.string().max(400).nullable().optional(),
    leadership: z.string().max(400).nullable().optional(),
    workrate: z.string().max(400).nullable().optional(),
    ikhlas: z.string().max(400).nullable().optional(),
    respect: z.string().max(400).nullable().optional(),
  })
  .strict()
  .optional();

export const quantityBreaksField = z
  .object({
    tiers: z
      .array(
        z
          .object({
            sku: z.string().trim().min(1, "quantity_breaks tier sku is required"),
            qty: z.number().int().min(1).max(50),
            badge: z.string().trim().min(1).max(40).optional(),
          })
          .strict(),
      )
      .min(2, "quantity_breaks needs at least 2 tiers"),
  })
  .strict()
  .superRefine((value, ctx) => {
    const seen = new Set<number>();
    for (const tier of value.tiers) {
      if (seen.has(tier.qty)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: "quantity_breaks tier quantities must be unique" });
        return;
      }
      seen.add(tier.qty);
    }
  })
  .optional();

export const descriptionI18nField = localeRecord(z.string().min(1).max(8000), "description_i18n").optional();
export const faqI18nField = localeRecord(z.array(faqItemSchema).max(FAQ_LIMITS.max), "faq_i18n").optional();
export const pillarsI18nField = localeRecord(
  z.record(z.string(), z.string().max(400)),
  "pillars_i18n",
).optional();
export const benefitsI18nField = localeRecord(
  z.array(z.string().min(1).max(200)).max(8),
  "benefits_i18n",
).optional();

const commonFields = {
  // ── Spec 015 capability atoms (FR-A02) ────────────────────────────────────
  // Optional and nullable: an omitted atom means "use the kind default", which
  // keeps every pre-015 product correct with no backfill. Validated against the
  // same closed sets the resolver reads, so a bad atom is refused by name at the
  // create boundary instead of being stored and refused later.
  //
  // C2-07: these were missing from the create contract entirely, so the create
  // tools could not express a service or entitlement product — the resolver
  // reads fulfillment_type, not product_kind.
  fulfillment_type: fulfillmentTypeSchema.nullable().optional(),
  inventory_policy: inventoryPolicySchema.nullable().optional(),
  delivery_method: deliveryMethodSchema.nullable().optional(),
  payment_policy: paymentPolicySchema.nullable().optional(),
  requires_package: z.boolean().optional(),
  free_claim_limit: z.number().int().min(1).max(100).optional(),
  download_limit: z.number().int().min(1).max(100).optional(),
  billing_model: billingModelField,
  title: z.string({ required_error: "title is required" }).trim().min(1, "title is required").max(150),
  slug: z.string().trim().min(1).max(120).optional(),
  description: z.string().trim().max(8000).nullable().optional(),
  price_cents: z.number().int("price_cents must be a whole number").min(0, "price_cents cannot be negative").optional(),
  compare_at_price_cents: z.number().int().min(0).nullable().optional(),
  faq: faqField,
  pillars: pillarsField,
  quantity_breaks: quantityBreaksField,
  description_i18n: descriptionI18nField,
  faq_i18n: faqI18nField,
  pillars_i18n: pillarsI18nField,
  benefits_i18n: benefitsI18nField,
  currency: z
    .string()
    .trim()
    .toUpperCase()
    .refine((c) => (ALLOWED_STORE_CURRENCIES as readonly string[]).includes(c), {
      message: `currency must be one of ${ALLOWED_STORE_CURRENCIES.join(", ")}`,
    })
    .optional(),
};

const productContractUnion = z.discriminatedUnion(
  "product_kind",
  [
    z.object({ product_kind: z.literal("physical"), ...commonFields }).strict(),
    z.object({ product_kind: z.literal("digital_download"), ...commonFields }).strict(),
    z.object({ product_kind: z.literal("external_link"), ...commonFields, external_url: httpsUrlField }).strict(),
    z.object({ product_kind: z.literal("power_up"), ...commonFields, power_up: powerUpField }).strict(),
    z.object({ product_kind: z.literal("bundle"), ...commonFields }).strict(),
    z.object({ product_kind: z.literal("preorder"), ...commonFields }).strict(),
    z.object({ product_kind: z.literal("service_event"), ...commonFields }).strict(),
    z.object({ product_kind: z.literal("gift_card"), ...commonFields }).strict(),
  ],
  { errorMap: () => ({ message: `product_kind must be one of ${CONTRACT_KINDS.join(", ")}` }) },
);

export const productCreateContract = productContractUnion
  .superRefine((value, ctx) => {
    if (value.billing_model === "free") {
      if (value.price_cents !== undefined && value.price_cents !== 0) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["price_cents"], message: "price_cents must be 0 for a free product" });
      }
      if (value.compare_at_price_cents != null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["compare_at_price_cents"],
          message: "compare_at_price_cents is not allowed on a free product",
        });
      }
    } else if (value.price_cents === undefined) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["price_cents"], message: "price_cents is required for a one_time product" });
    }
  })
  .transform((value) => ({ ...value, price_cents: value.price_cents ?? 0 }));

export type ProductCreateContract = z.output<typeof productCreateContract>;

export type ProductContractError = { field: string; message: string };
export type ProductContractResult =
  | { ok: true; value: ProductCreateContract }
  | { ok: false; errors: ProductContractError[] };

function issueToErrors(issue: z.ZodIssue): ProductContractError[] {
  if (issue.code === z.ZodIssueCode.unrecognized_keys) {
    return issue.keys.map((key) => ({ field: [...issue.path, key].join("."), message: `${key} is not a field of this product kind` }));
  }
  const field = issue.path.length ? issue.path.join(".") : "product";
  return [{ field, message: issue.message }];
}

/**
 * Parse a create payload. `product_kind` defaults to `physical` (the column
 * default); `billing_model` defaults to `one_time` (every kind's default).
 */
export function parseProductCreateInput(input: unknown): ProductContractResult {
  const raw = input && typeof input === "object" && !Array.isArray(input) ? { ...(input as Record<string, unknown>) } : {};
  if (raw.product_kind === undefined || raw.product_kind === null) raw.product_kind = "physical";
  const parsed = productCreateContract.safeParse(raw);
  if (parsed.success) return { ok: true, value: parsed.data };
  return { ok: false, errors: parsed.error.issues.flatMap(issueToErrors) };
}

export function formatProductContractErrors(errors: ProductContractError[]): string {
  return errors.map((e) => (e.message.startsWith(e.field) ? e.message : `${e.field}: ${e.message}`)).join("; ");
}

/**
 * The columns the product authority persists for a parsed contract. Nothing
 * from the contract is dropped: kind-specific fields map to their column
 * (`external_url`) or to `metadata.power_up`.
 */
export function contractToProductFields(value: ProductCreateContract): Record<string, unknown> {
  const fields: Record<string, unknown> = {
    title: value.title,
    product_kind: value.product_kind,
    billing_model: value.billing_model,
    price_cents: value.price_cents,
  };
  if (value.slug !== undefined) fields.slug = value.slug;
  if (value.description !== undefined) fields.description = value.description;
  if (value.currency !== undefined) fields.currency = value.currency;
  if (value.compare_at_price_cents !== undefined) fields.compare_at_price_cents = value.compare_at_price_cents;
  if (value.faq !== undefined) fields.faq = value.faq;
  if (value.pillars !== undefined) fields.pillars = value.pillars;
  if (value.product_kind === "external_link") fields.external_url = value.external_url;
  // Full-page extras ride metadata, matching the public metadata contract
  // (migration 20261207190000): quantity_breaks + the three *_i18n maps.
  const metadata: Record<string, unknown> = {};
  if (value.product_kind === "power_up") {
    metadata.power_up = { multiplier: value.power_up.multiplier, duration_hours: value.power_up.duration_hours };
  }
  if (value.quantity_breaks !== undefined) metadata.quantity_breaks = value.quantity_breaks;
  if (value.description_i18n !== undefined) metadata.description_i18n = value.description_i18n;
  if (value.faq_i18n !== undefined) metadata.faq_i18n = value.faq_i18n;
  if (value.pillars_i18n !== undefined) metadata.pillars_i18n = value.pillars_i18n;
  if (value.benefits_i18n !== undefined) metadata.benefits_i18n = value.benefits_i18n;
  if (Object.keys(metadata).length > 0) fields.metadata = metadata;
  // C2-07: an atom the contract accepts must reach the insert. Before this the
  // create tools validated these and then dropped them, so a product could be
  // created as "physical" while the caller believed they had asked for
  // "digital". Only defined values are forwarded, so an omitted atom still means
  // "kind default".
  const atoms = [
    "fulfillment_type",
    "inventory_policy",
    "delivery_method",
    "payment_policy",
    "requires_package",
    "free_claim_limit",
    "download_limit",
  ] as const;
  for (const key of atoms) {
    if (value[key] !== undefined) fields[key] = value[key];
  }
  return fields;
}
