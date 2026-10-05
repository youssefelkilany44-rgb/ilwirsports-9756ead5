/**
 * Pure helpers shared by the admin product editor (client) and the product
 * write path (server). No server-only imports — safe for both bundles and
 * directly unit-testable.
 *
 * Pre-launch defects (Phase D, 2026-10-05):
 *  - D-01: a blank SKU was written as "" — two blank-SKU variants collide on
 *    the `product_variants_sku_key` unique constraint. Blank/whitespace SKUs
 *    are normalised to NULL (Postgres UNIQUE allows many NULLs).
 *  - D-02: drag/drop uploads were stored with alt = NULL, so publish readiness
 *    flagged `missing_alt` forever. Uploads now default to the product title.
 */

/** User-facing copy for a real unique-SKU collision. */
export const SKU_CONFLICT_MESSAGE = "That SKU is already used by another variant";

/** Blank or whitespace-only SKU -> null; otherwise the trimmed SKU. */
export function normalizeSku(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/** Returns a copy of a variant payload with its `sku` normalised. */
export function normalizeVariantSku<T extends { sku?: unknown }>(
  variant: T,
): Omit<T, "sku"> & { sku: string | null } {
  return { ...variant, sku: normalizeSku(variant.sku) };
}

function errorText(err: unknown): string {
  if (!err) return "";
  if (typeof err === "string") return err;
  const e = err as { message?: unknown; details?: unknown };
  return [e.message, e.details].filter((x) => typeof x === "string").join(" ");
}

/** True when an error is the variants SKU unique-constraint violation. */
export function isSkuConflictError(err: unknown): boolean {
  const text = errorText(err);
  if (!text) return false;
  if (text.includes(SKU_CONFLICT_MESSAGE)) return true;
  if (/product_variants_sku_key/i.test(text)) return true;
  const code = (err as { code?: unknown } | null)?.code;
  return code === "23505" && /\bsku\b/i.test(text);
}

const TOASTED = Symbol.for("ilwir.store.errorToasted");

/**
 * Marks an error as already surfaced to the user, so a caller further up the
 * chain can re-throw it (to stop a success path) without a duplicate toast.
 */
export function markErrorToasted<T>(err: T): T {
  if (err && typeof err === "object") {
    try {
      (err as any)[TOASTED] = true;
    } catch {
      /* frozen error object — worst case is a duplicate toast */
    }
  }
  return err;
}

export function wasErrorToasted(err: unknown): boolean {
  return Boolean(err && typeof err === "object" && (err as any)[TOASTED] === true);
}

/** Human-readable reason from a failed product save (server text preserved). */
export function productSaveErrorMessage(err: unknown): string {
  const text = errorText(err).trim();
  return text || "Couldn't save the product. Please try again.";
}

/** Toast copy for a failed variant write. */
export function variantErrorMessage(err: unknown): string {
  if (isSkuConflictError(err)) return SKU_CONFLICT_MESSAGE;
  const text = errorText(err).trim();
  return text || "Couldn't save the variant. Please try again.";
}

/**
 * Default alt text for an uploaded product image: "<title> — image N".
 * Falls back to "Product image N" when the product has no title yet.
 */
export function defaultImageAlt(title: unknown, index: number): string {
  const n = Number.isFinite(index) && index > 0 ? Math.floor(index) : 1;
  const clean = typeof title === "string" ? title.trim().replace(/\s+/g, " ") : "";
  // product_images.alt is validated to <= 200 chars server-side.
  const base = clean ? clean.slice(0, 170) : "Product image";
  return clean ? `${base} — image ${n}` : `${base} ${n}`;
}

/**
 * F-007: `products.status` defaults to 'published' in the DB (enum
 * store_entity_status allows 'draft'), and `catalog_visible` defaults to true.
 * A brand-new product that is not being published must be written as a
 * consistent non-visible draft. Existing rows keep their visibility (the
 * publish/unpublish RPCs own transitions). Returns the patch to merge, or null.
 */
export function newProductDraftVisibility(input: {
  existed: boolean;
  isPublishing: boolean;
}): { is_active: false; status: "draft"; catalog_visible: false } | null {
  if (input.existed || input.isPublishing) return null;
  return { is_active: false, status: "draft", catalog_visible: false };
}

/** Keeps an authored alt, otherwise falls back to `defaultImageAlt`. */
export function resolveImageAlt(alt: unknown, title: unknown, index: number): string {
  const authored = typeof alt === "string" ? alt.trim() : "";
  return authored ? authored.slice(0, 200) : defaultImageAlt(title, index);
}
