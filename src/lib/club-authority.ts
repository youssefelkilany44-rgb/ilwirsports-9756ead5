/**
 * Who the viewer is on a club, decided once.
 *
 * Authority used to be re-derived at three sites — `meRole: myMember?.role`
 * in clubs.functions.ts, and `role === "owner" || role === "admin"` twice in
 * the club route. All three read `club_members` and none read `clubs.owner_id`,
 * so an owner whose membership row was missing or blocked by RLS was offered
 * "Join free" on the club they own.
 *
 * Constitution Principle VIII: authority comes from the owning record. The
 * membership row may add a role; it may not be the only source of one. And a
 * read that failed must never quietly downgrade someone — that is the same bug
 * wearing a different hat, so a failed read yields "indeterminate" and the
 * surface shows neither a join door nor an owner control.
 */

/** Ordered weakest → strongest. `indeterminate` is outside the order. */
export type Authority = "indeterminate" | "visitor" | "member" | "admin" | "owner";

export type ClubAuthorityInput = {
  /** The club row. `null` when the club read failed or returned nothing. */
  club: { owner_id?: string | null; listing_kind?: string | null } | null;
  /** The signed-in viewer, or `null` when signed out. */
  viewerId: string | null;
  /** The viewer's `club_members.role`, or `null` when they hold no row. */
  meRole: string | null;
  /**
   * False when the club read failed. Signed-out is not a failure — it is a
   * visitor — so this is about the read, not the session.
   */
  clubReadOk: boolean;
  /**
   * False when the membership read failed. A rejected membership read cannot
   * be told apart from "holds no row" by its result alone, which is exactly
   * why the caller must pass the error through instead of `?? null`.
   */
  membershipReadOk: boolean;
};

/**
 * A directory hub is nobody's club. Historic seeding left `owner_id` set on
 * directory rows, and club-model §1.1 forbids presenting that as a real owner,
 * so the `owner_id` path is gated on the same `listing_kind` test that
 * joinClub, the club-limit count and listRepresentableClubs already apply.
 */
function isCommunity(club: { listing_kind?: string | null } | null): boolean {
  return ((club?.listing_kind ?? "directory") as string) === "community";
}

export function clubAuthority(input: ClubAuthorityInput): Authority {
  const { club, viewerId, meRole, clubReadOk, membershipReadOk } = input;

  // Cannot be evaluated → say so. Never guess downward.
  if (!clubReadOk || !club) return "indeterminate";
  if (!membershipReadOk) return "indeterminate";

  if (!viewerId) return "visitor";

  // The owning record wins, and only for a club that can really be owned.
  if (isCommunity(club) && club.owner_id && club.owner_id === viewerId) {
    return "owner";
  }

  // Membership enriches. An owner-role row on a community club is still an
  // owner even if owner_id is unset — the column is the primary source, not
  // the only one.
  if (meRole === "owner") return isCommunity(club) ? "owner" : "member";
  if (meRole === "admin") return "admin";
  if (meRole) return "member";

  return "visitor";
}

/** May act on the club as staff. Never true for `indeterminate`. */
export function canManageClub(authority: Authority): boolean {
  return authority === "owner" || authority === "admin";
}

/** Holds a place in the club. Never true for `indeterminate`. */
export function isClubMember(authority: Authority): boolean {
  return authority === "owner" || authority === "admin" || authority === "member";
}

/**
 * May create things here, so no surface of theirs is ever hidden for being
 * empty (Principle IX). Identical to canManageClub today; named separately
 * because the reachability rule is about creation rights, not staff rank, and
 * the two could diverge without the rule changing.
 */
export function canCreateInClub(authority: Authority): boolean {
  return canManageClub(authority);
}
