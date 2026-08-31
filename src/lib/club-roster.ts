/**
 * How much of a club's roster a viewer may see.
 *
 * A stranger gets the recruiting pitch — how large the club is and who leads
 * it — without a member directory. Members get the full list.
 *
 * Two rules constrain the shape of this:
 *
 * 1. Principle III. The roster joins `profiles`, whose columns are granted
 *    individually. A select naming a revoked column makes Postgres reject the
 *    ENTIRE query, so widening this projection does not trim the roster, it
 *    deletes the section. The reduced view must therefore be a narrower READ,
 *    never a full read filtered afterwards — which is also the only version
 *    that does not ship member identities to a viewer who must not have them.
 *
 * 2. The reduced view is a normal state, not a failure. It must never borrow
 *    the "couldn't load" treatment, and the count it shows is the true member
 *    count, not the length of the trimmed list.
 */
import type { Authority } from "@/lib/club-authority";
import { isClubMember } from "@/lib/club-authority";

/** The `club_members.role` values that lead a club. */
export const LEADER_ROLES = ["owner", "admin", "captain", "vice_captain"] as const;
export type LeaderRole = (typeof LEADER_ROLES)[number];

export type RosterMember = {
  user_id: string;
  role: string | null;
  joined_at?: string | null;
  profiles?: { display_name?: string | null; avatar_url?: string | null } | null;
};

export type RosterView = {
  /** `full` lists everyone; `leaders` is the count plus who leads. */
  kind: "full" | "leaders";
  members: RosterMember[];
  /** The true member count, always — never `members.length` in `leaders`. */
  count: number;
  /** True when members are withheld because of who is looking, not a failure. */
  reduced: boolean;
};

export function isLeaderRole(role: string | null | undefined): role is LeaderRole {
  return !!role && (LEADER_ROLES as readonly string[]).includes(role);
}

/** Leaders first, in rank order, so a trimmed list still reads sensibly. */
function byLeadership(a: RosterMember, b: RosterMember): number {
  const rank = (r: string | null) => {
    const i = (LEADER_ROLES as readonly string[]).indexOf(r ?? "");
    return i === -1 ? LEADER_ROLES.length : i;
  };
  return rank(a.role) - rank(b.role);
}

/**
 * Decide what to render from what was read.
 *
 * `count` is passed separately because a non-member's read returns only the
 * leaders; the club's size comes from `clubs.member_count`, not from counting
 * the rows that came back.
 */
export function rosterView(input: {
  members: RosterMember[];
  count: number;
  authority: Authority;
}): RosterView {
  const { members, count, authority } = input;

  if (isClubMember(input.authority)) {
    return {
      kind: "full",
      members: [...members].sort(byLeadership),
      count,
      reduced: false,
    };
  }

  // Visitor, or indeterminate. Leaders only — and this is a defensive trim:
  // the read is expected to have asked for leaders alone (see rosterRoleFilter),
  // so this should already be all it received.
  void authority;
  return {
    kind: "leaders",
    members: members.filter((m) => isLeaderRole(m.role)).sort(byLeadership),
    count,
    reduced: true,
  };
}

/**
 * The `role` filter the query should apply for this viewer, or `null` to read
 * every member.
 *
 * This is the half that makes the reduction real. Call it at the read site so
 * a non-member's request never asks the database for identities they may not
 * have — filtering after the fact would leak them over the wire.
 */
export function rosterRoleFilter(authority: Authority): readonly LeaderRole[] | null {
  return isClubMember(authority) ? null : LEADER_ROLES;
}
