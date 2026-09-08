/**
 * Who may post a club announcement — pure, unit-testable.
 *
 * Announcements are one-to-many and owner-authored (002-club-chat §2:
 * announcements and chat are distinct surfaces with distinct
 * permissions). The authority contract (club-authority.ts) recognises an
 * owner from `clubs.owner_id` even when their `club_members` row is
 * missing — the composer must honour the same rule, or an owner the
 * club page greets as owner is told "permission denied" at the composer.
 *
 * Directory rows (`listing_kind != 'community'`) are nobody's club
 * (club-model §1.1): a seeded `owner_id` there never authorises anyone.
 */

export type AnnouncementAuthorInput = {
  club: { owner_id?: string | null; listing_kind?: string | null } | null;
  viewerId: string | null;
  /** The viewer's `club_members.role`, or null when they hold no row. */
  memberRole: string | null;
};

function isCommunityListing(club: { listing_kind?: string | null }): boolean {
  return (club.listing_kind ?? "directory") === "community";
}

/**
 * True when the viewer may post an announcement in this club.
 * Owner via the owning record (community only), or an owner/admin
 * membership row (community only — a directory row confers nothing).
 */
export function canPostClubAnnouncement(input: AnnouncementAuthorInput): boolean {
  const { club, viewerId, memberRole } = input;
  if (!club || !viewerId) return false;
  if (!isCommunityListing(club)) return false;
  if (club.owner_id && club.owner_id === viewerId) return true;
  return memberRole === "owner" || memberRole === "admin";
}
