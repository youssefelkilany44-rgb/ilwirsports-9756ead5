/**
 * Quality gate for the PUBLIC "Trending clubs" / "Clubs growing fast" rail on
 * Discover + SEO hub pages.
 *
 * A brand-new (or junk) club starts at 1 member — the founder. Surfacing those
 * on public, guest- and crawler-visible pages let a single-member spam club
 * (e.g. a name that is just a repeated character) appear as "trending", which
 * cheapens the brand and pollutes SEO. Requiring at least a founder + one joiner
 * keeps the public rail to clubs with real, minimal traction.
 *
 * Pure + tunable: bump MIN_TRENDING_CLUB_MEMBERS to raise the bar as the network
 * grows. Note this only gates the public *trending* rail — it does not hide any
 * club from its own page, search, or a member's own club list.
 */
export const MIN_TRENDING_CLUB_MEMBERS = 2;

export function selectTrendingClubs<T extends { member_count?: number | null }>(
  clubs: T[],
  limit: number,
  minMembers: number = MIN_TRENDING_CLUB_MEMBERS,
): T[] {
  return clubs.filter((c) => (c.member_count ?? 0) >= minMembers).slice(0, limit);
}
