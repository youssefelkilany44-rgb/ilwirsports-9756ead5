/**
 * Canonical club URLs — one page per club, not two.
 *
 * The seeded SEO clubs arrived in two generations. The newer one slugs a club
 * as `{city}-{sport}-club` ("kuala-lumpur-swimming-club"). An older one
 * produced `{sport}-{city}-club` with the first letter of every word in the
 * city eaten — "swimming-uala-umpur-club", "volleyball-ingapore-club",
 * "cycling-akarta-club" (Kuala Lumpur, Singapore, Jakarta).
 *
 * Both generations still exist as separate rows with the SAME club name, both
 * render, and both self-canonicalise — so the sitemap was handing search
 * engines two competing canonical URLs for identical content, on the domain
 * under AdSense review. 72 of 113 club URLs were the legacy shape.
 *
 * The rows themselves are production data and only their owner can remove
 * them. What code can do is stop publishing the duplicates and point the
 * legacy URL at the real one. This module is that decision, kept pure so it
 * can be tested without a database.
 */

/** Slugify a city the way the current generator does. */
export function citySlugPart(city: string): string {
  return city
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export type ClubRow = {
  id: string;
  slug: string;
  name: string;
  city: string | null;
  sportSlug: string | null;
  updatedAt: string | null;
};

/** Re-exported so club callers keep one import. Defined in sitemap-quality. */
export { isJunkSlug } from "@/lib/sitemap-quality";
import { isJunkSlug as slugIsJunk } from "@/lib/sitemap-quality";

/** The slug this club would get today, or null when we cannot know. */
export function expectedSlug(club: Pick<ClubRow, "city" | "sportSlug">): string | null {
  if (!club.city || !club.sportSlug) return null;
  const city = citySlugPart(club.city);
  if (!city) return null;
  return `${city}-${club.sportSlug}-club`;
}

/** Group key for "these rows are the same club". */
export function identityKey(club: Pick<ClubRow, "name" | "city">): string {
  return `${club.name.trim().toLowerCase()}::${(club.city ?? "").trim().toLowerCase()}`;
}

/**
 * Pick the one row that owns the canonical URL for each real club.
 *
 * Preference order within a duplicate group:
 *   1. the row whose slug already matches today's generator,
 *   2. otherwise the most recently updated row,
 *   3. ties break on slug so the result is deterministic across runs — a
 *      sitemap that reshuffles its canonicals on every build is worse than
 *      one that picks imperfectly but sticks to it.
 */
export function pickCanonicalClubs(rows: ClubRow[]): ClubRow[] {
  const groups = new Map<string, ClubRow[]>();
  for (const row of rows) {
    if (!row.slug || slugIsJunk(row.slug)) continue;
    const key = identityKey(row);
    const bucket = groups.get(key);
    if (bucket) bucket.push(row);
    else groups.set(key, [row]);
  }

  const winners: ClubRow[] = [];
  for (const bucket of groups.values()) {
    const sorted = [...bucket].sort((a, b) => {
      const aMatch = a.slug === expectedSlug(a) ? 0 : 1;
      const bMatch = b.slug === expectedSlug(b) ? 0 : 1;
      if (aMatch !== bMatch) return aMatch - bMatch;
      const aTs = a.updatedAt ?? "";
      const bTs = b.updatedAt ?? "";
      if (aTs !== bTs) return aTs < bTs ? 1 : -1;
      return a.slug < b.slug ? -1 : 1;
    });
    winners.push(sorted[0]);
  }
  return winners;
}

/** The public origin clubs are published under. */
export const PUBLIC_ORIGIN = "ilwirsports.app" as const;

/**
 * The canonical public path for a club: `/club/<slug>`, singular.
 *
 * The club wizard used to preview `ilwir.com/clubs/<slug>` — a domain ILWIR does
 * not own, on the plural in-app path rather than the public one. That is the URL
 * a founder reads while naming their club and the one they copy to share it, so
 * it has to match what `sitemap-clubs.xml` actually publishes.
 */
export function publicClubPath(slug: string): string {
  return `/club/${slug}`;
}

export function publicClubUrl(slug: string): string {
  return `${PUBLIC_ORIGIN}${publicClubPath(slug)}`;
}

/**
 * Where /club/{slug} should say its canonical is. Returns the club's own URL
 * unless a sibling row owns the canonical, in which case the legacy URL points
 * at it and stops competing with it.
 */
export function canonicalPathFor(club: ClubRow, canonicalBySlug: Map<string, string>): string {
  const owner = canonicalBySlug.get(identityKey(club));
  return `/club/${owner ?? club.slug}`;
}
