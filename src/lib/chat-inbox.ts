/**
 * How the Chats inbox is organised.
 *
 * The tab shipped as ONE flat list of four unrelated thread kinds — a session's
 * group chat, a club's group chat, a private thread with a host, and an ordinary
 * DM — separated only by a row of pills that filtered by LIFECYCLE
 * (all / active / hosting / upcoming / ended / cancelled / blocked / history).
 * Eight pills that answer "what state is it in", and none that answer the
 * question a person actually has: "is this a match, or a person?"
 *
 * Worse, `lifecycle ?? "active"` meant every row with no lifecycle — every DM —
 * rendered a green "Live" chip with a broadcast icon. A conversation with a
 * friend is not live. When a badge is on every row it carries no information,
 * and it was sitting on the same line as the title, which is why session names
 * were being squeezed to nothing.
 *
 * So: segment by WHAT THE THREAD IS, which the row data already knows, and
 * treat lifecycle as something only a session-shaped thread has.
 */

export type ChatKind = "session" | "club" | "direct" | "session_dm";

export type InboxRow = {
  kind: ChatKind;
  lifecycle?: "active" | "upcoming" | "ended" | "cancelled" | "locked" | "blocked";
  isHost?: boolean;
  otherUserId?: string;
};

/** The segments, in tab order. "all" always leads. */
export const CHAT_SEGMENTS = ["all", "sessions", "clubs", "people", "hosts"] as const;
export type ChatSegment = (typeof CHAT_SEGMENTS)[number];

/**
 * Which segment a thread belongs to. Exactly one — a thread is never in two,
 * which is the whole point of segments over filters.
 */
export function chatSegmentOf(row: InboxRow): Exclude<ChatSegment, "all"> {
  if (row.kind === "session") return "sessions";
  if (row.kind === "club") return "clubs";
  // A host thread is a DM by shape but not by purpose: it is about one session,
  // and burying it among friends is how hosts get ignored.
  if (row.kind === "session_dm") return "hosts";
  return "people";
}

/** A thread is archived when it is over, not when it is quiet. */
export function isArchivedRow(row: InboxRow): boolean {
  const lc = row.lifecycle ?? "active";
  return lc === "ended" || lc === "cancelled" || lc === "locked" || lc === "blocked";
}

/**
 * Lifecycle is a property of a fixture, not of a friendship.
 *
 * Only session-shaped threads can be live, upcoming or ended. Rendering the
 * chip for a DM produced the "Live" badge on every row in the list.
 */
export function showsLifecycle(row: InboxRow): boolean {
  if (row.kind === "session" || row.kind === "club") return true;
  // A host thread inherits its session's state — that IS informative, but only
  // once the session has actually ended or been cancelled.
  return row.kind === "session_dm" && isArchivedRow(row);
}

export function segmentCounts<T extends InboxRow>(
  rows: readonly T[],
): Record<ChatSegment, number> {
  const counts: Record<ChatSegment, number> = {
    all: 0,
    sessions: 0,
    clubs: 0,
    people: 0,
    hosts: 0,
  };
  for (const r of rows) {
    counts.all += 1;
    counts[chatSegmentOf(r)] += 1;
  }
  return counts;
}

export function filterBySegment<T extends InboxRow>(
  rows: readonly T[],
  segment: ChatSegment,
): T[] {
  if (segment === "all") return [...rows];
  return rows.filter((r) => chatSegmentOf(r) === segment);
}

/**
 * Segments worth showing. An empty segment is a dead end, so it is hidden —
 * except People and Sessions, which are the two the tab is fundamentally about
 * and which should stay put rather than appearing and vanishing as threads
 * come and go.
 */
export function visibleSegments(counts: Record<ChatSegment, number>): ChatSegment[] {
  const always = new Set<ChatSegment>(["all", "sessions", "people"]);
  return CHAT_SEGMENTS.filter((s) => always.has(s) || counts[s] > 0);
}

/** Online inside this window. Matches the admin console's own definition. */
export const ONLINE_WINDOW_MS = 5 * 60 * 1000;
/** Past this, "recently active" is not worth saying. */
const RECENT_WINDOW_MS = 60 * 60 * 1000;

export type PresenceState = { state: "online" } | { state: "recent"; minutes: number } | null;

/**
 * Real presence, from `user_presence.last_seen_at` — the same signal the admin
 * console calls "Online now". This replaces the "Live" chip on person rows:
 * the old one was decoration, this one is true or it is absent.
 */
export function presenceState(
  lastSeenAt: string | null | undefined,
  now: number = Date.now(),
): PresenceState {
  if (!lastSeenAt) return null;
  const seen = Date.parse(lastSeenAt);
  if (!Number.isFinite(seen)) return null;
  const age = now - seen;
  // A clock skew into the future is still "now", not a negative age.
  if (age <= ONLINE_WINDOW_MS) return { state: "online" };
  if (age <= RECENT_WINDOW_MS) return { state: "recent", minutes: Math.round(age / 60000) };
  return null;
}
