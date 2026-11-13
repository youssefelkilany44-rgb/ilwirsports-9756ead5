/**
 * Honest public club copy from the canonical club's actual membership mode.
 * Avoids presenting an open directory hub as a private founder-led chapter.
 * This does not claim that a session, conversation, or attendee exists.
 */
export type PublicClubAccess = {
  listing_kind?: string | null;
  join_policy?: string | null;
  is_recruiting?: boolean | null;
};

export function publicClubCopy(club: PublicClubAccess) {
  const isHub = club.listing_kind === "directory";
  const closed = club.join_policy === "closed" || club.is_recruiting === false;
  const request = !closed && club.join_policy === "request";
  const action = closed
    ? "Explore club"
    : request
      ? "Request to join"
      : isHub
        ? "Join public hub"
        : "Join club";
  const description = isHub
    ? "An open community meeting hub for players. Join to connect with others, introduce yourself and help organize local games. Sessions appear when members actually host them."
    : request
      ? "This community chapter reviews membership requests. Open the club to see its details and request access."
      : closed
        ? "This community chapter is not currently accepting new members. Explore its public information and events."
        : "Connect with this community chapter and explore its real player-organized sessions and activities.";
  return {
    isHub,
    action,
    description,
    headline: isHub ? "Join this public sports hub" : "Become part of this club",
    eyebrow: isHub ? "Public community hub" : "Community chapter",
  };
}
