/**
 * Audit tool for S-X22: Misclassified directory rows.
 *
 * Identifies clubs marked as listing_kind = 'directory' (or null)
 * that have active signals:
 * 1. Members other than the owner (role != 'owner' or non-creator member)
 * 2. Scheduled sessions (sessions.club_id)
 * 3. Club announcements (club_announcements.club_id)
 */

export interface MisclassifiedClubResult {
  id: string;
  name: string;
  owner_id?: string | null;
  listing_kind?: string | null;
  reasons: string[];
}

export function findMisclassifiedClubs(
  clubs: Array<{ id: string; name: string; owner_id?: string | null; listing_kind?: string | null }>,
  memberships: Array<{ club_id: string; user_id: string; role?: string | null }> = [],
  sessions: Array<{ id: string; club_id: string; title?: string }> = [],
  announcements: Array<{ id: string; club_id: string; title?: string }> = [],
): MisclassifiedClubResult[] {
  const misclassified: MisclassifiedClubResult[] = [];

  for (const club of clubs) {
    const isDirectory = (club.listing_kind ?? "directory") !== "community";
    if (!isDirectory) continue;

    const clubMembers = memberships.filter((m) => m.club_id === club.id);
    const nonOwnerMembers = clubMembers.filter(
      (m) => m.role !== "owner" && m.user_id !== club.owner_id,
    );
    const clubSessions = sessions.filter((s) => s.club_id === club.id);
    const clubAnnouncements = announcements.filter((a) => a.club_id === club.id);

    const reasons: string[] = [];
    if (nonOwnerMembers.length > 0) {
      reasons.push(`${nonOwnerMembers.length} non-owner member(s)`);
    }
    if (clubSessions.length > 0) {
      reasons.push(`${clubSessions.length} session(s)`);
    }
    if (clubAnnouncements.length > 0) {
      reasons.push(`${clubAnnouncements.length} announcement(s)`);
    }

    if (reasons.length > 0) {
      misclassified.push({
        id: club.id,
        name: club.name,
        owner_id: club.owner_id,
        listing_kind: club.listing_kind,
        reasons,
      });
    }
  }

  return misclassified;
}
