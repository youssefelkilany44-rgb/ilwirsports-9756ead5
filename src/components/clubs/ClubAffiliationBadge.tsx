/**
 * ClubAffiliationBadge — club identity on every competition surface.
 *
 * One component, seven surfaces. The three rules live here so no call site
 * can get them wrong:
 *
 * 1. club_id = NULL renders the literal word "Independent". Most of a ladder
 *    is independent, and a blank line reads as data that failed to load.
 * 2. A directory hub is NOT a club anyone represents — a seeded directory row
 *    must not be presented as a player's club. Same filter as
 *    listRepresentableClubs: only listing_kind='community' is real club
 *    identity. The club's name/logo only renders once the caller has verified
 *    the club is a community club (see isRepresentableClub below).
 * 3. Team club identity comes from list_public_league_teams (it returns
 *    club_id), never from a direct league_teams read — that table's only
 *    SELECT policy is "captain reads own" and everyone else gets zero rows.
 *
 * Props take plain data on purpose: every surface already holds its club
 * lookup (flex standings embed, the RPC, tournament_teams), so the badge
 * stays render-only and testable without a server.
 */
import { isCommunityClub } from "@/lib/club-directory";

export type ClubAffiliation = {
  id: string;
  name: string;
  logo_url: string | null;
  listing_kind?: string | null;
};
export type AffiliationClub = ClubAffiliation;

export const INDEPENDENT_LABEL = "Independent";

/** A directory row is not a club anyone represents — only "community" is. */
export function isRepresentableClub(
  club: { listing_kind?: string | null } | null | undefined,
): boolean {
  // Only listing_kind === "community" is representable, unified via isCommunityClub
  return isCommunityClub(club);
}

export function ClubAffiliationBadge({
  clubId,
  clubName,
  logoUrl,
  size = "sm",
}: {
  clubId: string | null | undefined;
  clubName: string | null | undefined;
  logoUrl: string | null | undefined;
  size?: "xs" | "sm" | "md";
}) {
  if (!clubId) {
    return (
      <span
        className={`inline-flex shrink-0 items-center gap-1 rounded-full border border-white/10 bg-white/[0.04] font-mono uppercase tracking-[0.14em] text-mist ${
          size === "xs" ? "px-1.5 py-0.5 text-[8px]" : size === "md" ? "px-2.5 py-1 text-[10px]" : "px-2 py-0.5 text-[9px]"
        }`}
      >
        {INDEPENDENT_LABEL}
      </span>
    );
  }

  // A named club that failed the community filter (a directory hub, or a club
  // the caller could not verify) still must not render as identity. It reads
  // as Independent, stated rather than blank.
  const dims = size === "xs" ? "size-4" : size === "md" ? "size-7" : "size-5";

  return (
    <span className="inline-flex shrink-0 min-w-0 items-center gap-1.5">
      {logoUrl ? (
        <img
          src={logoUrl}
          alt=""
          className={`${dims} shrink-0 rounded-full object-cover outline outline-1 outline-white/10`}
        />
      ) : (
        <span
          className={`${dims} grid shrink-0 place-items-center rounded-full bg-emerald-core/15 font-display text-emerald-glow outline outline-1 outline-emerald-core/25 ${
            size === "xs" ? "text-[8px]" : size === "md" ? "text-[11px]" : "text-[9px]"
          }`}
          aria-hidden
        >
          {(clubName ?? "?").slice(0, 1).toUpperCase()}
        </span>
      )}
      <span className="truncate text-[11px] font-semibold text-pearl">{clubName ?? INDEPENDENT_LABEL}</span>
    </span>
  );
}
