/** One grounded editorial taxonomy shared by MCP clients.
 * The public Journal uses source relationships, not AI-guessed keywords.
 */
export const ILWIR_ARTICLE_CATEGORIES = [
  { id: "session", label: "Session stories", source: "session_id", description: "Real completed matchday reports and recaps backed by session facts" },
  { id: "store", label: "Store & kits", source: "product_id", description: "Physical, digital and free product guides backed by published catalogue records" },
  { id: "guide", label: "Guides & tips", source: "independent", description: "Original sports, community and practical knowledge articles" },
] as const;

export function articleCategory(row: { session_id?: string | null; product_id?: string | null }) {
  if (row.session_id) return "session" as const;
  if (row.product_id) return "store" as const;
  return "guide" as const;
}

export function summarizeEditorialCatalog(
  rows: readonly { session_id?: string | null; product_id?: string | null; status?: string | null; hero_job_status?: string | null }[],
) {
  const categories = { session: 0, store: 0, guide: 0 };
  const statuses: Record<string, number> = {};
  const heroJobs: Record<string, number> = {};
  for (const row of rows) {
    categories[articleCategory(row)] += 1;
    const status = row.status ?? "unknown";
    statuses[status] = (statuses[status] ?? 0) + 1;
    const hero = row.hero_job_status ?? "idle";
    heroJobs[hero] = (heroJobs[hero] ?? 0) + 1;
  }
  return { categories, statuses, heroJobs };
}
