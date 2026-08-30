/**
 * When a tournament match is played, said in a way a player can act on.
 *
 * The organizer HAS been able to schedule a match all along: the manage screen
 * asks for "Match start (YYYY-MM-DD HH:mm)" and `scheduleMatchAsSession` writes
 * it. But it wrote the time onto a newly created SESSION and linked it through
 * `tournament_matches.session_id` — and that session is created with
 * `visibility: "private"`. Meanwhile `tournament_matches.scheduled_at` has
 * existed since the first migration and was never written and never read.
 *
 * So the kick-off time was stored in the one place no player could reach, and
 * every bracket card read "Scheduled" with no time under it — the single fact a
 * player opens a bracket to find.
 *
 * The fix keeps the time on the MATCH row, which players can already read, and
 * this module turns it into a label. Pure: tournament pages need a real
 * bracket and real rows to open, so the formatting has to be testable on its
 * own.
 */

/** Malaysia-first, like every other scheduled surface in the app. */
export const TOURNAMENT_TZ = "Asia/Kuala_Lumpur";

export type MatchWhen =
  | { kind: "final" }
  | { kind: "unscheduled" }
  | { kind: "upcoming"; label: string }
  | { kind: "started"; label: string };

function formatKickoff(iso: string, tz: string): string {
  const d = new Date(iso);
  const date = new Intl.DateTimeFormat("en-GB", {
    timeZone: tz,
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(d);
  const time = new Intl.DateTimeFormat("en-GB", {
    timeZone: tz,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d);
  return `${date} · ${time}`;
}

/**
 * What to show under a bracket card.
 *
 * A finished match outranks its kick-off time — the result is the news. An
 * unplayed match with no time says so plainly rather than pretending: "Scheduled"
 * on a match nobody has scheduled is the lie this replaces.
 */
export function matchWhen(
  match: { scheduled_at?: string | null; completed_at?: string | null },
  now: Date,
  tz: string = TOURNAMENT_TZ,
): MatchWhen {
  if (match.completed_at) return { kind: "final" };

  const iso = match.scheduled_at;
  if (!iso) return { kind: "unscheduled" };
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return { kind: "unscheduled" };

  const label = formatKickoff(iso, tz);
  return at.getTime() > now.getTime()
    ? { kind: "upcoming", label }
    : { kind: "started", label };
}

/** One short string for a card that has room for exactly one. */
export function matchWhenText(
  match: { scheduled_at?: string | null; completed_at?: string | null },
  now: Date,
  tz: string = TOURNAMENT_TZ,
): string {
  const when = matchWhen(match, now, tz);
  switch (when.kind) {
    case "final":
      return "Final";
    case "unscheduled":
      return "Not scheduled yet";
    case "upcoming":
      return when.label;
    case "started":
      // Deliberately not "Live": nothing here proves anyone is on court. It
      // states what is known — the kick-off has passed and no result is in.
      return `Kicked off · ${when.label}`;
  }
}
