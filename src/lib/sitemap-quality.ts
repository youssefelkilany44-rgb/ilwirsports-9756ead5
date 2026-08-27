/**
 * What is fit to submit to a search engine.
 *
 * Nothing gated the public sitemaps, so anything typed into the app became a
 * URL handed to Google. The live sitemaps carried, among 356 URLs:
 *   /club/klllllllllllllllllllllllllllllllllllllll   (test typing)
 *   /venues/hgfhc-mp9lte66                           (test typing)
 *   two /venues/best-bola-challenger-futsal-centre-* (same venue, twice)
 *   eight duplicate club pairs, each self-canonicalising
 * on the domain under AdSense review.
 *
 * These are the two rules that are unambiguously code's job: never publish the
 * same thing twice, and never publish a name that is obviously keyboard mash.
 * Deciding whether a *real but thin* page belongs in the index is an SEO call
 * for the owner, so nothing here removes a page merely for being quiet.
 */

/**
 * A slug no real place, club or sport produces.
 *
 * Deliberately narrow: the only thing it rejects is a run of five identical
 * characters. Real names never do that, and a wider heuristic would start
 * eating legitimate venues. `hgfhc` is junk to a human but not to a regex —
 * that one needs a person, which is why it is reported rather than guessed at.
 */
export function isJunkSlug(slug: string): boolean {
  return /(.)\1{4,}/.test(slug);
}

/** Normalised identity for "these two rows are the same thing". */
export function identityOf(name: string, qualifier?: string | null): string {
  return `${name.trim().toLowerCase().replace(/\s+/g, " ")}::${(qualifier ?? "").trim().toLowerCase()}`;
}

/**
 * Keep one row per identity, chosen by `rank` (lower wins), then by `tiebreak`
 * so the chosen URL is stable across builds. A sitemap that reshuffles its
 * canonical on every deploy teaches a crawler to trust none of them.
 */
export function dedupeByIdentity<T>(
  rows: T[],
  identity: (row: T) => string,
  rank: (row: T) => number,
  tiebreak: (row: T) => string,
): T[] {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const key = identity(row);
    const bucket = groups.get(key);
    if (bucket) bucket.push(row);
    else groups.set(key, [row]);
  }
  const out: T[] = [];
  for (const bucket of groups.values()) {
    out.push(
      [...bucket].sort((a, b) => {
        const ra = rank(a);
        const rb = rank(b);
        if (ra !== rb) return ra - rb;
        return tiebreak(a) < tiebreak(b) ? -1 : 1;
      })[0],
    );
  }
  return out;
}

/** Newest-first rank from an ISO timestamp; missing timestamps sort last. */
export function recencyRank(updatedAt: string | null | undefined): number {
  if (!updatedAt) return Number.MAX_SAFE_INTEGER;
  const ms = Date.parse(updatedAt);
  return Number.isNaN(ms) ? Number.MAX_SAFE_INTEGER : -ms;
}
