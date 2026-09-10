/**
 * ONE source of truth for session-chat lifecycle.
 *
 * Before this module the rules were re-implemented twice with different
 * constants: the /chats list used a 3h post-end grace window while the bottom
 * nav badge used 30 minutes, and the badge had no notion of a kicked
 * participant. The result was a tab badge that could disagree with the list it
 * links to. Both callers now share these rules, so a change lands in one place.
 */
export type SessionChatLifecycle = "upcoming" | "active" | "ended" | "locked" | "cancelled" | "blocked";

/** How long a chat stays open after the session's end time. */
export const SESSION_CHAT_GRACE_MS = 3 * 60 * 60 * 1000;

/** Assumed session length when only a start time is known. */
const DEFAULT_DURATION_MS = 2 * 60 * 60 * 1000;

export type SessionLifecycleRow = {
  status?: string | null;
  chat_status?: string | null;
  start_at?: string | null;
  end_at?: string | null;
};

/** Resolve the effective end instant of a session, or null when unknown. */
export function sessionEndMs(s: SessionLifecycleRow | null | undefined): number | null {
  if (!s) return null;
  if (s.end_at) return new Date(s.end_at).getTime();
  if (s.start_at) return new Date(s.start_at).getTime() + DEFAULT_DURATION_MS;
  return null;
}

export function classifySessionChatLifecycle(
  s: SessionLifecycleRow | null | undefined,
  partStatus: string,
  now: number = Date.now(),
): SessionChatLifecycle {
  if (partStatus === "kicked") return "blocked";
  if (!s) return "cancelled";
  if (s.status === "cancelled" || s.chat_status === "cancelled") return "cancelled";
  if (s.chat_status === "locked") return "locked";
  if (s.chat_status === "ended" || s.status === "completed") return "ended";
  const end = sessionEndMs(s);
  if (end && end + SESSION_CHAT_GRACE_MS < now) return "locked";
  if (s.status === "live") return "active";
  const start = s.start_at ? new Date(s.start_at).getTime() : null;
  if (start && start > now) return "upcoming";
  return "active";
}

/**
 * True when a session chat should contribute to unread badges: the chat is
 * still open and the viewer still has access to it.
 */
export function isSessionChatActive(
  s: SessionLifecycleRow | null | undefined,
  partStatus: string = "joined",
  now: number = Date.now(),
): boolean {
  const lifecycle = classifySessionChatLifecycle(s, partStatus, now);
  return lifecycle === "active" || lifecycle === "upcoming";
}
