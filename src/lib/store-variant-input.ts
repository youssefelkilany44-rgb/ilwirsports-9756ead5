import { z } from "zod";

/**
 * 021 T042 / FR-026 — the owned variant fields an MCP caller may set. Pure (no server clients) so the
 * contract is testable on its own. The database owns the columns: size and color are the variant
 * differentiators, and there is no title column. gtin and mpn are manufacturer identifiers and are not
 * settable here. `.strict()` refuses any other key.
 */
export const VARIANT_MAX = 100;

export const variantInputSchema = z
  .object({
    id: z.string().uuid().optional(),
    // Present but nullable: a blank SKU becomes NULL, so blank-SKU variants never collide on the unique key.
    sku: z.string().max(64).nullable(),
    size: z.string().trim().max(40).nullable().optional(),
    color: z.string().trim().max(40).nullable().optional(),
    stock: z.number().int().min(0).max(1_000_000),
    price_cents: z.number().int().min(0).max(100_000_000),
    package_id: z.string().uuid().nullable().optional(),
  })
  .strict();

/** A non-empty list is the normal case. An empty list needs clear:true, so it is never accidental. */
export const variantsInputSchema = z.array(variantInputSchema).max(VARIANT_MAX);

export type VariantInput = z.infer<typeof variantInputSchema>;

/** Blank SKU to null, trimmed. Applied before hashing and before the database, so both see one value. */
export function normalizeVariantInput(variants: VariantInput[]) {
  return variants.map((variant) => ({
    ...(variant.id ? { id: variant.id } : {}),
    sku: variant.sku && variant.sku.trim() ? variant.sku.trim() : null,
    size: variant.size ?? null,
    color: variant.color ?? null,
    stock: variant.stock,
    price_cents: variant.price_cents,
    package_id: variant.package_id ?? null,
  }));
}
