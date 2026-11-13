/**
 * Club SEO quality policy used by the public canonical/locale pages and sitemap.
 * Directory rows are discovery listings, not necessarily active communities.
 * Never manufacture content to force a listing into Google's index.
 */
export type ClubSeoSubstanceInput = {
  member_count?: number | null;
  description?: string | null;
  sessionsCount?: number;
  tournamentsCount?: number;
  listing_kind?: string | null;
  verified?: boolean | null;
};

export function isSubstantialClub(club: ClubSeoSubstanceInput): boolean {
  if ((club.sessionsCount ?? 0) > 0 || (club.tournamentsCount ?? 0) > 0) return true;

  const descriptionLength = club.description?.trim().length ?? 0;
  const memberCount = club.member_count ?? 0;

  if (club.listing_kind === "directory") {
    // A directory row with one owner and a stock one-line summary is not
    // independent editorial content. Verified, well-described listings or
    // demonstrably active/detailed directory clubs may be indexed.
    if (club.verified === true) return memberCount > 1 || descriptionLength >= 80;
    return memberCount > 1 && descriptionLength >= 220;
  }

  // Real community clubs need more than a single creator-only membership,
  // unless they already have a meaningful first-party description.
  return memberCount > 1 || descriptionLength >= 80;
}
