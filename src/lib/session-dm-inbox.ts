/**
 * Session host↔player private threads, as inbox rows.
 *
 * These threads (`session_dm_messages`) are a separate system from the global
 * DM threads (`dm_messages`) the Chats tab already lists. The consequence was
 * that a private message from a host — "bring a light shirt", "we moved to
 * court 3" — never appeared in the player's inbox at all. The only way back to
 * it was to remember which session it belonged to and walk into that session
 * again. A conversation you cannot find is a conversation you lost.
 *
 * A thread's identity is the pair (session_id, participant_user_id). The two
 * sides are always the session host and that participant, so the peer is
 * whichever of the two you are not.
 */

export type SessionDmMessageRow = {
  session_id: string;
  participant_user_id: string;
  sender_id: string;
  body: string | null;
  media_url: string | null;
  hidden_at: string | null;
  created_at: string;
};

export type SessionDmThread = {
  /** Stable key: one thread per (session, participant). */
  key: string;
  sessionId: string;
  participantUserId: string;
  /** The other person in the thread — null when the host is unknown. */
  peerUserId: string | null;
  /** True when the viewer is the host side of this thread. */
  viewerIsHost: boolean;
  lastBody: string | null;
  lastMediaUrl: string | null;
  lastHidden: boolean;
  lastAt: string;
  lastFromMe: boolean;
};

export function threadKey(sessionId: string, participantUserId: string): string {
  return `${sessionId}:${participantUserId}`;
}

/**
 * Collapse a flat message list into one row per thread, newest first.
 * `hostBySession` resolves the other side when the viewer is the participant.
 */
export function groupSessionDmThreads(
  messages: SessionDmMessageRow[],
  viewerId: string,
  hostBySession: Map<string, string | null>,
): SessionDmThread[] {
  const latest = new Map<string, SessionDmMessageRow>();
  for (const m of messages) {
    const key = threadKey(m.session_id, m.participant_user_id);
    const seen = latest.get(key);
    if (!seen || m.created_at > seen.created_at) latest.set(key, m);
  }

  const threads: SessionDmThread[] = [];
  for (const [key, m] of latest) {
    const viewerIsHost = viewerId !== m.participant_user_id;
    const host = hostBySession.get(m.session_id) ?? null;
    // Defensive: a viewer who is neither the participant nor the session's
    // host has no business seeing this thread. RLS also allows admins through,
    // and an admin's inbox is not the place to surface other people's DMs.
    if (viewerIsHost && host !== viewerId) continue;
    threads.push({
      key,
      sessionId: m.session_id,
      participantUserId: m.participant_user_id,
      peerUserId: viewerIsHost ? m.participant_user_id : host,
      viewerIsHost,
      lastBody: m.body,
      lastMediaUrl: m.media_url,
      lastHidden: !!m.hidden_at,
      lastAt: m.created_at,
      lastFromMe: m.sender_id === viewerId,
    });
  }

  threads.sort((a, b) => (a.lastAt < b.lastAt ? 1 : a.lastAt > b.lastAt ? -1 : 0));
  return threads;
}

/** One-line preview for a thread row, mirroring the DM list's vocabulary. */
export function previewFor(thread: SessionDmThread): string {
  if (thread.lastHidden) return "Message deleted";
  if (thread.lastBody && thread.lastBody.trim()) return thread.lastBody;
  if (thread.lastMediaUrl) return "📷 Photo";
  return "Say salaam";
}

/**
 * Unread = messages in the thread from the other side, after my last read.
 * A thread with no read marker counts every incoming message as unread.
 */
export function unreadCount(
  messages: SessionDmMessageRow[],
  thread: SessionDmThread,
  viewerId: string,
  lastReadAt: string | null,
): number {
  return messages.filter(
    (m) =>
      m.session_id === thread.sessionId &&
      m.participant_user_id === thread.participantUserId &&
      m.sender_id !== viewerId &&
      !m.hidden_at &&
      (!lastReadAt || m.created_at > lastReadAt),
  ).length;
}
