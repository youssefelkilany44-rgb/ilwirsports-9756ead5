import { classifySessionChatLifecycle } from "@/lib/session-chat-lifecycle";
import { formatDmTimestamp } from "@/lib/dm-format";
import { threadKey } from "@/lib/session-dm-inbox";
import type { ChatInboxRecord } from "@/lib/chat-inbox-pages";

export type ChatRow = {
  id: string;
  kind: "session" | "club" | "direct" | "session_dm";
  refId: string;
  title: string;
  preview: string;
  avatar?: string | null;
  badge?: "session" | "club";
  unread?: number;
  ts?: string | null;
  isGroup?: boolean;
  isHost?: boolean;
  lifecycle?: "active" | "upcoming" | "ended" | "cancelled" | "locked" | "blocked";
  readOnly?: boolean;
  /** For direct messages: the other user's handle/username slug or fallback id used in /u/$handle, and userId for /dm/$userId */
  otherUserId?: string;
  /** For direct messages: the other user's display tier for ring + name styling. */
  otherTier?: string | null;
  /** For direct messages: whether the other user has the ILWIR blue tick. */
  otherVerified?: boolean;
  /** user_presence.last_seen_at for the other party — real presence, or nothing. */
  otherLastSeenAt?: string | null;
  sortTs?: number;
  previewKey?: string;
  previewParams?: Record<string, string | number>;
  /** Epoch ms of an upcoming session's kickoff, for the match-day countdown pill. */
  startAtMs?: number | null;
  /** session_dm only: the session the private host thread belongs to. */
  sessionId?: string;
  /** session_dm only: the participant side of the thread (its stable key). */
  participantUserId?: string;
  /** session_dm only: session title, shown as the chip that gives the thread context. */
  contextTitle?: string;
  /** Database-backed recurrence series; only used to collapse future inbox rows. */
  recurrenceSeriesId?: string;
  /** Actual fixture end timestamp; distinct from chat's 3-hour grace period. */
  recurrenceEndsAtMs?: number | null;
};

export function projectInboxRecords(records: ChatInboxRecord[], uid: string): ChatRow[] {
  const rows = records.map((item): ChatRow => {
    if (item.kind === "session") return sessionRow(item.session, item.is_host, "joined");
    const last = item.last;
    const ts = item.last_at;
    if (item.kind === "club") {
      return {
        id: `club-${item.ref_id}`, kind: "club", refId: item.ref_id,
        title: item.title ?? "Club", avatar: item.avatar_url, badge: "club", isGroup: true,
        preview: last?.body ?? "", previewKey: last ? undefined : "chats.message.noMessages",
        ts: ts ? formatDmTimestamp(ts) : null, sortTs: ts ? Date.parse(ts) : 0, lifecycle: "active",
      };
    }
    const prof = item.profile;
    const privateThread = item.kind === "session_dm";
    const preview = last?.deleted ? "Message deleted"
      : last?.kind === "image" ? "📷 Photo"
      : last?.kind === "audio" ? "🎤 Voice message"
      : last?.kind === "text" ? (last.body ?? "")
      : last?.kind ? `[${last.kind}]` : "Say salaam";
    const mine = last?.sender_id === uid;
    return {
      id: privateThread ? `session-dm-${threadKey(item.ref_id, item.participant_id!)}` : `direct-${item.ref_id}`,
      kind: item.kind, refId: item.ref_id,
      ...(privateThread ? { sessionId: item.ref_id, participantUserId: item.participant_id!,
        contextTitle: item.session?.title ?? "Session" } : { lifecycle: "active" as const }),
      title: prof?.display_name ?? prof?.username ?? (privateThread && !item.is_host ? "Host" : "Player"),
      preview: privateThread && mine ? `You: ${preview}` : preview,
      previewKey: privateThread ? undefined : mine ? "chats.preview.you"
        : last?.deleted ? "chats.message.deleted"
        : last?.kind === "image" ? "chats.message.photo"
        : last?.kind === "audio" ? "chats.message.voiceMessage" : undefined,
      previewParams: !privateThread && mine ? { message: preview } : undefined,
      avatar: prof?.avatar_url ?? null, otherUserId: item.peer_id ?? undefined,
      otherTier: prof?.display_tier ?? null, otherVerified: !!prof?.is_verified,
      otherLastSeenAt: privateThread ? undefined : prof?.last_seen_at,
      ts: ts ? formatDmTimestamp(ts) : null, sortTs: ts ? Date.parse(ts) : 0,
    };
  });
  // Preserve people -> hosted sessions -> joined sessions -> clubs, with stable ties.
  const bucket = (row: ChatRow) => row.kind === "direct" || row.kind === "session_dm" ? 0
    : row.kind === "session" ? (row.isHost ? 1 : 2) : 3;
  return rows.sort((a, b) => bucket(a) - bucket(b)
    || (a.kind === "club" ? 0 : (b.sortTs ?? b.startAtMs ?? 0) - (a.sortTs ?? a.startAtMs ?? 0))
    || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

function classifyLifecycle(s: any, partStatus: string): NonNullable<ChatRow["lifecycle"]> {
  // Shared with the bottom-nav unread badge — see src/lib/session-chat-lifecycle.ts.
  return classifySessionChatLifecycle(s, partStatus) as NonNullable<ChatRow["lifecycle"]>;
}

function sessionRow(s: any, isHost: boolean, partStatus: string): ChatRow {
  const start = s.start_at ? new Date(s.start_at) : null;
  const lifecycle = classifyLifecycle(s, partStatus);
  const live = lifecycle === "active" && s.status === "live";
  const readOnly =
    Boolean(s.chat_read_only) ||
    lifecycle === "ended" ||
    lifecycle === "locked" ||
    lifecycle === "cancelled" ||
    lifecycle === "blocked";
  const preview =
    lifecycle === "cancelled"
      ? "Session cancelled"
      : lifecycle === "blocked"
        ? "You no longer have access"
        : lifecycle === "ended"
          ? "Chat archived"
          : lifecycle === "locked"
            ? "Chat locked"
            : live
              ? "Live now"
              : isHost
                ? "You're hosting"
                : "Pre-match huddle";
  return {
    id: `session-${s.id}`,
    kind: "session",
    refId: s.id,
    title: s.title ?? "Session",
    preview,
    previewKey:
      lifecycle === "cancelled"
        ? "chats.status.sessionCancelled"
        : lifecycle === "blocked"
          ? "chats.status.noAccess"
          : lifecycle === "ended"
            ? "chats.status.archived"
            : lifecycle === "locked"
              ? "chats.status.locked"
              : live
                ? "chats.status.liveNow"
                : isHost
                  ? "chats.status.hosting"
                  : "chats.status.prematch",
    badge: "session",
    isGroup: true,
    isHost,
    ts: start ? formatDmTimestamp(start) : null,
    unread: 0,
    lifecycle,
    readOnly,
    startAtMs: start ? start.getTime() : null,
  };
}
