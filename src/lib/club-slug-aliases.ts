/**
 * Legacy club slugs that must keep resolving.
 *
 * The football community club was created with the name
 * "⚽ Kuala Lumpur Football Community 🇲🇾" and landed on the slug `e` — the
 * emoji stripped down to a single letter — so a real club sat on
 * ilwirsports.app/club/e. The row is renamed to a readable slug by migration
 * 20261215120000, and this map keeps every existing link working: the old
 * address redirects to the new one instead of 404ing.
 *
 * One entry per renamed club, never a wildcard: a redirect that guesses would
 * be worse than a 404.
 */
export const CLUB_SLUG_ALIASES: Readonly<Record<string, string>> = {
  e: "kuala-lumpur-football-community",
  // The swimming club was seeded with the same first-letter-eaten bug
  // ("swimming-uala-umpur-club"), renamed by data on 2026-12-17. Same rule:
  // one entry per renamed club, never a wildcard.
  "swimming-uala-umpur-club": "kuala-lumpur-swimming-club",
};


export function aliasedClubSlug(slug: string): string | null {
  return CLUB_SLUG_ALIASES[slug] ?? null;
}

