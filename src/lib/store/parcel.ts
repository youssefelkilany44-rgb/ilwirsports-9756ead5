/**
 * Parcel truth for marketplace export (TikTok Shop / Shopee batch upload).
 *
 * Rules:
 *  - Only physical goods need parcel data. `products.fulfillment_type` already
 *    carries 'physical' | 'digital' | 'service' | 'entitlement' | 'bundle' |
 *    'none'; `requires_package` is the legacy flag for the same idea.
 *  - A variant override wins over the product default, field by field. A size-L
 *    shirt may weigh more without repeating every dimension.
 *  - Nothing is ever defaulted to zero. An incomplete physical SKU is refused
 *    at export and reported, because a guessed weight mis-prices shipping and
 *    a marketplace will reject the file.
 *
 * Pure module: no server imports, so the admin UI can use the same rules.
 */

export type ParcelFields = {
  weight_g?: number | null;
  length_cm?: number | null;
  width_cm?: number | null;
  height_cm?: number | null;
};

export type ParcelProduct = ParcelFields & {
  id: string;
  title: string;
  slug?: string | null;
  fulfillment_type?: string | null;
  requires_package?: boolean | null;
  metadata?: Record<string, unknown> | null;
};

export type ResolvedParcel = {
  weight_g: number;
  length_cm: number;
  width_cm: number;
  height_cm: number;
};

export const PARCEL_FIELD_LABELS = {
  weight_g: "Weight",
  length_cm: "Length",
  width_cm: "Width",
  height_cm: "Height",
} as const;

export type ParcelFieldKey = keyof typeof PARCEL_FIELD_LABELS;

/** True when this product must carry parcel data to be exportable. */
export function needsParcel(product: {
  fulfillment_type?: string | null;
  requires_package?: boolean | null;
}): boolean {
  if (product.requires_package === true) return true;
  return (product.fulfillment_type ?? "").toLowerCase() === "physical";
}

function positive(n: unknown): n is number {
  return typeof n === "number" && Number.isFinite(n) && n > 0;
}

/**
 * Merge product defaults with variant overrides and metadata fallback.
 * Missing or invalid dimensions/weight -> returns parcel: null with missing fields.
 */
export function getParcel(
  product: ParcelProduct,
  variant?: Partial<ParcelFields> | null,
): { parcel: ResolvedParcel | null; missing: ParcelFieldKey[] } {
  if (!needsParcel(product)) return { parcel: null, missing: [] };

  const metaParcel =
    product.metadata &&
    typeof product.metadata === "object" &&
    product.metadata.parcel &&
    typeof product.metadata.parcel === "object"
      ? (product.metadata.parcel as Record<string, unknown>)
      : null;

  const pick = (key: ParcelFieldKey): number | null => {
    const v = variant?.[key];
    if (positive(v)) return v;
    const p = product[key];
    if (positive(p)) return p;
    const m = metaParcel?.[key];
    if (positive(m)) return m;
    return null;
  };

  const weight_g = pick("weight_g");
  const length_cm = pick("length_cm");
  const width_cm = pick("width_cm");
  const height_cm = pick("height_cm");

  const missing = (["weight_g", "length_cm", "width_cm", "height_cm"] as const).filter(
    (key) => pick(key) == null,
  );

  if (weight_g == null || length_cm == null || width_cm == null || height_cm == null) {
    return { parcel: null, missing: [...missing] };
  }
  return { parcel: { weight_g, length_cm, width_cm, height_cm }, missing: [] };
}

/**
 * Backward-compatible alias for getParcel.
 */
export function resolveParcel(
  product: ParcelProduct,
  variant?: Partial<ParcelFields> | null,
): { parcel: ResolvedParcel | null; missing: ParcelFieldKey[] } {
  return getParcel(product, variant);
}

/** Human list for the refusal report: "Weight, Width". */
export function formatMissingFields(missing: readonly ParcelFieldKey[]): string {
  return missing.map((key) => PARCEL_FIELD_LABELS[key]).join(", ");
}

/** Kilograms with 3 decimals — the unit both marketplaces expect. */
export function gramsToKg(weightG: number): number {
  return Math.round((weightG / 1000) * 1000) / 1000;
}
