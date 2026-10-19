/**
 * 021 FR-007 — public-catalogue eligibility, client-safe.
 *
 * Pure slug guard shared by server readers and the browser upsell read in
 * ProductDetail. It lives outside `store-public-catalogue.server.ts` because a
 * `.server` module must never enter the client bundle (Phase C review finding);
 * the server module re-exports both names, so server callers are unchanged.
 *
 * The excluded slugs are the two QA products the D5 service-role read found
 * ACTIVE in the live catalogue (HANDOFF 2026-10-16). Exact slugs, not a prefix
 * rule, so a real product can never be hidden by accident. Delete once the
 * owner data fix (OD-2) is verified live.
 */
export const PUBLIC_CATALOGUE_EXCLUDED_SLUGS: readonly string[] = [
  "qa-free-dua-card",
  "qa-ramadan-training-plan",
];

/** One guard for every public reader. Exact slug match only. */
export function isPublicCatalogueEligible(product: { slug?: string | null } | null | undefined): boolean {
  if (!product) return false;
  const slug = typeof product.slug === "string" ? product.slug.trim().toLowerCase() : "";
  if (!slug) return true; // a row without a slug cannot be reached by any public URL
  return !PUBLIC_CATALOGUE_EXCLUDED_SLUGS.includes(slug);
}
