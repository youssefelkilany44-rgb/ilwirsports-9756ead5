/**
 * Spec036 R228 — contextual links from a public sport/city hub to real,
 * independently published/indexable editorial pages.
 *
 * A sitemap is only discovery evidence. Link only public CMS receipts, never
 * admin drafts, session recaps, product promotions, or raw model output.
 * Pure selector keeps DB errors and invalid strings out of crawlable SSR HTML.
 */
export type CityEditorialCandidate = {
  slug: string | null;
  title: string | null;
  city: string | null;
  country_code: string | null;
  status: string | null;
  session_id: string | null;
  product_id: string | null;
  metadata: unknown;
};
export type CityEditorialLink = { slug: string; title: string };

export function selectCityEditorialLinks(
  rows: readonly CityEditorialCandidate[],
  city: string,
  maximum = 3,
): CityEditorialLink[] {
  const seen = new Set<string>();
  const eligible = rows.filter((row) => {
    if (row.status !== "published" || row.country_code !== "MY" ||
        row.session_id || row.product_id ||
        !row.metadata || typeof row.metadata !== "object" || Array.isArray(row.metadata) ||
        (row.metadata as Record<string, unknown>).indexable !== true) return false;
    if (!row.slug || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(row.slug) ||
        row.slug.length > 160 || !row.title?.trim() || row.title.trim().length > 200 ||
        seen.has(row.slug)) return false;
    seen.add(row.slug);
    return true;
  });
  const inCity = (r: CityEditorialCandidate) =>
    Number((r.city ?? "").trim().toLowerCase() === city.trim().toLowerCase());
  // Database newest-first order survives within each city relevance tier.
  return eligible.sort((a, b) => inCity(b) - inCity(a))
    .slice(0, Math.max(0, Math.min(5, Math.floor(maximum))))
    .map((row) => ({ slug: row.slug!, title: row.title!.trim() }));
}
