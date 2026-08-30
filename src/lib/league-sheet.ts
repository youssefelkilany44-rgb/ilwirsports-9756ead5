/**
 * Score-sheet sign-off state and MVP tallying, kept pure so they can be tested.
 *
 * A Flex result has been two-sided since it shipped. A Team League fixture had
 * one side — whatever the organizer typed. The difference here is that a team
 * fixture has *two* opponents' captains, so "the opponent confirmed" means
 * both signatures, not one.
 */

export const SHEET_STATUSES = ["draft", "pending_confirm", "confirmed", "disputed"] as const;
export type LeagueSheetStatus = (typeof SHEET_STATUSES)[number];

/** Mirrors autoConfirmStaleFlexResults, which has used 48 hours since it shipped. */
export const SHEET_AUTO_CONFIRM_HOURS = 48;

export type SheetSignatures = {
  status: LeagueSheetStatus;
  homeConfirmedAt: string | null;
  awayConfirmedAt: string | null;
};

export type SheetProgress = {
  /** How many of the two captains have signed. */
  signed: 0 | 1 | 2;
  /** True once nothing more can change without the organizer reopening it. */
  final: boolean;
  label: string;
};

export function sheetProgress(s: SheetSignatures): SheetProgress {
  const signed = ((s.homeConfirmedAt ? 1 : 0) + (s.awayConfirmedAt ? 1 : 0)) as 0 | 1 | 2;
  switch (s.status) {
    case "confirmed":
      return { signed: 2, final: true, label: "Both captains signed" };
    case "disputed":
      return { signed, final: true, label: "Disputed — with the organizer" };
    case "pending_confirm":
      return {
        signed,
        final: false,
        label:
          signed === 0
            ? "Waiting on both captains"
            : "One signed · one to go",
      };
    default:
      return { signed: 0, final: false, label: "Draft — not submitted" };
  }
}

/** Which side, if either, this user still has to sign for. */
export function pendingSideFor(args: {
  status: LeagueSheetStatus;
  userId: string | null | undefined;
  homeCaptainId: string | null | undefined;
  awayCaptainId: string | null | undefined;
  homeConfirmedAt: string | null;
  awayConfirmedAt: string | null;
}): "home" | "away" | null {
  if (args.status !== "pending_confirm" || !args.userId) return null;
  if (args.userId === args.homeCaptainId && !args.homeConfirmedAt) return "home";
  if (args.userId === args.awayCaptainId && !args.awayConfirmedAt) return "away";
  return null;
}

/**
 * Whether a sheet has sat unanswered long enough to go through on its own.
 * Silence is not an objection forever — a season cannot wait on a captain who
 * has stopped answering.
 */
export function sheetIsStale(
  status: LeagueSheetStatus,
  submittedAt: string | Date | null | undefined,
  now: Date = new Date(),
): boolean {
  if (status !== "pending_confirm" || !submittedAt) return false;
  const t = submittedAt instanceof Date ? submittedAt : new Date(submittedAt);
  if (Number.isNaN(t.getTime())) return false;
  return now.getTime() - t.getTime() >= SHEET_AUTO_CONFIRM_HOURS * 60 * 60 * 1000;
}

export type MvpStandingRow = { userId: string; votes: number };

/**
 * Votes per candidate, most first. Ties break on user id so the order is
 * stable between renders rather than depending on Map insertion.
 */
export function mvpStanding(
  votes: ReadonlyArray<{ candidateUserId: string }>,
): MvpStandingRow[] {
  const tally = new Map<string, number>();
  for (const v of votes) {
    tally.set(v.candidateUserId, (tally.get(v.candidateUserId) ?? 0) + 1);
  }
  return [...tally.entries()]
    .map(([userId, count]) => ({ userId, votes: count }))
    .sort((a, b) => b.votes - a.votes || a.userId.localeCompare(b.userId));
}

/**
 * The winner, or null when nobody leads outright. A tie has no player of the
 * match — announcing one of two equal names would be inventing a result.
 */
export function mvpWinner(standing: readonly MvpStandingRow[]): MvpStandingRow | null {
  if (standing.length === 0) return null;
  if (standing.length === 1) return standing[0];
  return standing[0].votes > standing[1].votes ? standing[0] : null;
}

/** "4 of 11 voted" — how much of the squad has had its say. */
export function mvpTurnoutLabel(totalVotes: number, eligible: number): string {
  if (eligible === 0) return "Nobody was named for this match";
  return `${totalVotes} of ${eligible} voted`;
}
