import { createFileRoute, redirect, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { motion, AnimatePresence } from "framer-motion";
import { SmartImage } from "@/components/SmartImage";
import { PlayerAvatar } from "@/components/identity/PlayerAvatar";
import { ArrowLeft, Send, Loader2, Lock, Trash2, ArrowDown, HelpCircle, Radio, Clock, MapPin, Users, Crown, ShieldAlert, Unlock, Pin, MoreVertical } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { createSafeChannel, safeSubscribe, safeRemoveChannel } from "@/integrations/supabase/safe-channel";
import { requireAuthClient } from "@/lib/require-auth-client";
import { currentUserId } from "@/lib/current-user";
import { cn } from "@/lib/utils";
import { AttachmentMenu } from "@/components/chat/AttachmentMenu";
import { RecorderButton } from "@/components/chat/RecorderButton";
import { REACTIONS, useReactionPicker } from "@/components/chat/ReactionBar";
import { TypingDots } from "@/components/chat/TypingDots";
import { ChatBubble } from "@/components/chat/ChatBubble";
import { DateDivider, formatDayLabel, isSameLocalDay } from "@/components/chat/DateDivider";
import { SystemRow } from "@/components/chat/SystemRow";
import { ReplyPreviewStrip, type QuoteSource } from "@/components/chat/ReplyQuote";
import { reconcileUnread, seedSeen } from "@/lib/chat-unread";
import { Shimmer } from "@/components/ui/Shimmer";
import { BackButton } from "@/components/navigation/BackButton";
import { useMotionPreference } from "@/hooks/use-motion-preference";
import { useChatSystemNotifEnabled } from "@/lib/chat-system-notif-prefs";
import { useUserId } from "@/hooks/use-user-id";
import { useVisibleChatRead } from "@/hooks/use-visible-chat-read";
import { latestReadCursor, mergeReadCursors, isReadThrough } from "@/lib/chat-read-cursor";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";

export const Route = createFileRoute("/sessions_/$sessionId/chat")({
  beforeLoad: async () => {
    await requireAuthClient();
  },
  head: () => ({ meta: [{ title: "Session Chat — ILWIR" }] }),
  component: ChatRoute,
});

/**
 * After a session ends or is cancelled, the chat stays usable for this
 * many milliseconds so players can wrap up. After the grace expires the
 * chat shows a read-only "closed" screen instead.
 */
const CHAT_GRACE_MS = 3 * 60 * 60 * 1000;
const CHAT_TEXT_SEND_UNCONFIRMED_MS = 15_000;

function formatGraceCountdown(ms: number): string {
  if (ms <= 0) return "any moment";
  const totalMin = Math.ceil(ms / 60000);
  if (totalMin < 60) return `${totalMin}m`;
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h < 24) return m > 0 ? `${h}h ${m}m` : `${h}h`;
  const d = Math.floor(h / 24);
  const rh = h % 24;
  return rh > 0 ? `${d}d ${rh}h` : `${d}d`;
}

const closeAtTimeFmt =
  typeof Intl !== "undefined"
    ? new Intl.DateTimeFormat(undefined, {
        weekday: "short",
        hour: "numeric",
        minute: "2-digit",
      })
    : null;
function formatCloseAt(ms: number): string {
  if (!closeAtTimeFmt || !Number.isFinite(ms)) return "";
  return closeAtTimeFmt.format(new Date(ms));
}

type Profile = {
  display_name: string | null;
  avatar_url: string | null;
  display_tier?: string | null;
  is_verified?: boolean | null;
};
type Msg = {
  id: string;
  session_id?: string;
  user_id: string;
  body: string | null;
  media_url: string | null;
  kind: "text" | "image" | "voice" | "system";
  duration_ms: number | null;
  media_width: number | null;
  media_height: number | null;
  deleted_at: string | null;
  created_at: string;
  /** Optional reply target (additive — references session_chat_messages.id). */
  reply_to_id?: string | null;
  profiles?: Profile | null;
  /** Optimistic state for messages not yet confirmed by the backend. */
  pending?: boolean;
  failed?: boolean;
  deliveryUnknown?: boolean;
};
type Reaction = { id: string; message_id: string; user_id: string; emoji: string };

function ChatRoute() {
  const actor = useUserId();
  const { sessionId } = Route.useParams();
  if (!actor) return <div className="grid min-h-dvh place-items-center"><Loader2 className="animate-spin" /></div>;
  return <ChatPage key={`${actor}:${sessionId}`} />;
}

function ChatPage() {
  const { sessionId } = Route.useParams();
  const { reduced: motionReduced } = useMotionPreference();
  const chatSystemNotifs = useChatSystemNotifEnabled();
  const [messages, setMessages] = useState<Msg[]>([]);
  const [reactions, setReactions] = useState<Reaction[]>([]);
  const [text, setText] = useState("");
  const [meId, setMeId] = useState<string | null>(null);
  const [meName, setMeName] = useState<string>("You");
  const [sessionTitle, setSessionTitle] = useState<string>("Session Chat");
  const [sessionMeta, setSessionMeta] = useState<{
    start_at: string | null;
    end_at: string | null;
    venue_name: string | null;
    status: string | null;
    host_id: string | null;
    participants: number;
    isHost: boolean;
    chat_status: string;
    chat_read_only: boolean;
    chat_locked_at: string | null;
    chat_archived_at: string | null;
    chat_ended_summary: {
      messages?: number;
      players?: number;
      peak_hour?: string;
      closing_line?: string;
    } | null;
    chat_unlocked_until: string | null;
  }>({
    start_at: null,
    end_at: null,
    venue_name: null,
    status: null,
    host_id: null,
    participants: 0,
    isHost: false,
    chat_status: "active",
    chat_read_only: false,
    chat_locked_at: null,
    chat_archived_at: null,
    chat_ended_summary: null,
    chat_unlocked_until: null,
  });
  const [participantList, setParticipantList] = useState<
    Array<{
      user_id: string;
      display_name: string | null;
      avatar_url: string | null;
      isHost: boolean;
    }>
  >([]);
  const [participantsVisible, setParticipantsVisible] = useState(12);
  const [failedUploads, setFailedUploads] = useState<
    Array<{ id: string; file: File; reason: string }>
  >([]);
  const [now, setNow] = useState(() => Date.now());
  const [allowed, setAllowed] = useState<boolean | null>(null);
  // When the chat is closed because the session has ended or been cancelled,
  // we still want to render a clear, friendly explanation (vs. the generic
  // "Players only" gate). `null` => not closed for that reason.
  const [closedReason, setClosedReason] = useState<"ended" | "cancelled" | null>(null);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [reads, setReads] = useState<Record<string, string>>({});
  const [typingUsers, setTypingUsers] = useState<Record<string, { name: string; until: number }>>(
    {},
  );
  const [mounted, setMounted] = useState(false);
  const [initialReadAt, setInitialReadAt] = useState<string | null>(null);
  const firstUnreadScrolledRef = useRef(false);
  const textSendAttemptRef = useRef(new Map<string, number>());
  const textSendTimerRef = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const composerSendTokenRef = useRef(0);
  useEffect(() => {
    setMounted(true);
  }, []);
  // Leaving the screen must not leave a 15s unconfirmed timer or a late
  // resolution writing state into an unmounted tree. Clearing the attempt
  // ledger also makes every in-flight send stale, so its callbacks no-op.
  useEffect(() => {
    const timers = textSendTimerRef.current;
    const attempts = textSendAttemptRef.current;
    return () => {
      for (const timer of timers.values()) clearTimeout(timer);
      timers.clear();
      attempts.clear();
    };
  }, []);
  const [, force] = useState(0);
  const scrollRef = useRef<HTMLDivElement>(null);
  const profileCache = useRef<Map<string, Profile>>(new Map());
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const lastTypingSentRef = useRef(0);
  const { pickerFor, setPickerFor } = useReactionPicker();
  const [replyTo, setReplyTo] = useState<QuoteSource | null>(null);
  const msgRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  function jumpToMessage(id: string) {
    const el = msgRefs.current.get(id);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    el.classList.add("ring-2", "ring-emerald-glow/60", "rounded-2xl");
    setTimeout(() => {
      el.classList.remove("ring-2", "ring-emerald-glow/60", "rounded-2xl");
    }, 1400);
  }

  // Keep typing list fresh + tick countdown
  useEffect(() => {
    const id = setInterval(() => {
      force((n) => n + 1);
      setNow(Date.now());
    }, 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    let active = true;

    (async () => {
      if (!active) return;
      const uid = await currentUserId();
      setMeId(uid);

      const { data: s } = await supabase
        .from("sessions")
        .select(
          "id, title, host_id, start_at, end_at, venue_name, status, chat_status, chat_read_only, chat_locked_at, chat_archived_at, chat_ended_summary, chat_unlocked_until",
        )
        .eq("id", sessionId)
        .maybeSingle();
      if (!active) return;
      if (!s) {
        setAllowed(false);
        setLoading(false);
        return;
      }

      // Past = explicitly cancelled/completed, or end time (or +3h fallback)
      // is behind us. Past sessions stay viewable: chat keeps live writes for
      // 24h (the grace window), then drops to read-only history. We always
      // load messages and participants either way — render decides whether
      // the composer + reactions appear.
      const startMs = s.start_at ? new Date(s.start_at).getTime() : 0;
      const endMs = s.end_at ? new Date(s.end_at).getTime() : startMs + 3 * 60 * 60 * 1000;
      const isCancelled = s.status === "cancelled";
      const isPast = isCancelled || s.status === "completed" || (endMs > 0 && Date.now() > endMs);
      if (isPast) {
        setClosedReason(isCancelled ? "cancelled" : "ended");
      }
      setSessionTitle(s.title ?? "Session Chat");

      // Participant list (with profiles for avatar row)
      const { data: parts } = await supabase
        .from("session_participants")
        .select("user_id")
        .eq("session_id", sessionId)
        .in("status", ["joined", "attended"])
        .limit(50);
      const partIds = (parts ?? []).map((p) => p.user_id);
      let partProfiles: Array<{
        id: string;
        display_name: string | null;
        avatar_url: string | null;
        display_tier?: string | null;
        is_verified?: boolean | null;
      }> = [];
      if (partIds.length) {
        const { data: profs } = await supabase
          .from("profiles")
          .select("id, display_name, avatar_url, display_tier, is_verified")
          .in("id", partIds);
        partProfiles = (profs ?? []) as typeof partProfiles;
        for (const p of partProfiles) {
          profileCache.current.set(p.id, {
            display_name: p.display_name,
            avatar_url: p.avatar_url,
            display_tier: p.display_tier ?? null,
            is_verified: !!p.is_verified,
          });
        }
      }
      const enriched = partProfiles.map((p) => ({
        user_id: p.id,
        display_name: p.display_name,
        avatar_url: p.avatar_url,
        isHost: p.id === s.host_id,
      }));
      // Host first
      enriched.sort((a, b) => Number(b.isHost) - Number(a.isHost));
      setParticipantList(enriched);

      setSessionMeta({
        start_at: s.start_at ?? null,
        end_at: s.end_at ?? null,
        venue_name: s.venue_name ?? null,
        status: s.status ?? null,
        host_id: s.host_id ?? null,
        participants: partIds.length,
        isHost: uid === s.host_id,
        chat_status: (s as any).chat_status ?? "active",
        chat_read_only: !!(s as any).chat_read_only,
        chat_locked_at: (s as any).chat_locked_at ?? null,
        chat_archived_at: (s as any).chat_archived_at ?? null,
        chat_ended_summary: (s as any).chat_ended_summary ?? null,
        chat_unlocked_until: (s as any).chat_unlocked_until ?? null,
      });

      let canAccess = uid === s.host_id;
      if (!canAccess && uid) {
        const { data: p } = await supabase
          .from("session_participants")
          .select("status")
          .eq("session_id", sessionId)
          .eq("user_id", uid)
          .maybeSingle();
        canAccess = p?.status === "joined" || p?.status === "attended";
      }
      setAllowed(canAccess);
      if (!canAccess || !uid) {
        setLoading(false);
        return;
      }

      // Load my own profile name for typing presence
      const { data: myProf } = await supabase
        .from("profiles")
        .select("display_name, avatar_url, display_tier, is_verified")
        .eq("id", uid)
        .maybeSingle();
      if (myProf) {
        setMeName(myProf.display_name ?? "You");
        profileCache.current.set(uid, myProf as Profile);
      }

      // Initial messages
      const { data: msgs } = await supabase
        .from("session_chat_messages")
        .select(
          "id, session_id, user_id, body, media_url, kind, duration_ms, media_width, media_height, deleted_at, created_at, reply_to_id",
        )
        .eq("session_id", sessionId)
        .order("created_at", { ascending: true })
        .limit(200);

      const ids = Array.from(new Set((msgs ?? []).map((m) => m.user_id)));
      if (ids.length) {
        const { data: profs } = await supabase
          .from("profiles")
          .select("id, display_name, avatar_url, display_tier, is_verified")
          .in("id", ids);
        for (const p of (profs ?? []) as Array<{
          id: string;
          display_name: string | null;
          avatar_url: string | null;
          display_tier?: string | null;
          is_verified?: boolean | null;
        }>) {
          profileCache.current.set(p.id, {
            display_name: p.display_name,
            avatar_url: p.avatar_url,
            display_tier: p.display_tier ?? null,
            is_verified: !!p.is_verified,
          });
        }
      }

      if (!active) return;
      const hydrated = (msgs ?? []).map((m) => ({
        ...m,
        profiles: profileCache.current.get(m.user_id) ?? null,
      })) as Msg[];
      setMessages(hydrated);

      // Reactions for these messages
      if (hydrated.length) {
        const { data: rx } = await supabase
          .from("session_chat_reactions")
          .select("id, message_id, user_id, emoji")
          .in(
            "message_id",
            hydrated.map((m) => m.id),
          );
        if (active) setReactions((rx ?? []) as Reaction[]);
      }

      // Read receipts for this session
      const { data: rd } = await supabase
        .from("session_chat_reads")
        .select("user_id, last_read_at")
        .eq("session_id", sessionId);
      if (active) {
        const m: Record<string, string> = {};
        for (const r of rd ?? []) m[r.user_id] = r.last_read_at;
        setReads((prev) => mergeReadCursors(prev, m));
        // Snapshot my prior last_read_at before visible-message acknowledgement, so we can
        // anchor an unread-divider on first paint.
        setInitialReadAt(m[uid] ?? "");
      }
      setLoading(false);
      // Realtime channel lifecycle is owned by a separate effect keyed on
      // [sessionId, meId, allowed, readOnly] so reopens re-subscribe and
      // locked-at-mount players go live the instant the host reopens.
    })();

    return () => {
      active = false;
    };
  }, [sessionId]);

  const didInitialScrollRef = useRef(false);
  const atBottomRef = useRef(true);
  // Track every message id we've already accounted for so refetches/re-renders
  // never double-count, and so deletions/edits don't trip the unread badge.
  const seenIdsRef = useRef<Set<string>>(new Set());
  const [atBottom, setAtBottom] = useState(true);
  const [unreadCount, setUnreadCount] = useState(0);

  // ---- Virtualized message list (keeps long histories smooth) -----------
  // Uses dynamic measurement so each row reports its real height back to the
  // virtualizer, which is essential for varied content (text, images, voice).
  const rowVirtualizer = useVirtualizer({
    count: messages.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 84,
    overscan: 8,
    getItemKey: (index) => messages[index]?.id ?? index,
    measureElement:
      typeof ResizeObserver !== "undefined" ? (el) => el.getBoundingClientRect().height : undefined,
  });

  function scrollToBottom(behavior: ScrollBehavior = "smooth") {
    const el = scrollRef.current;
    if (!el) return;
    // Prefer the virtualizer when there are rows so dynamic heights settle
    // correctly; fall back to raw scrollTo for the empty state.
    if (messages.length > 0) {
      rowVirtualizer.scrollToIndex(messages.length - 1, { align: "end", behavior });
    } else {
      el.scrollTo({ top: el.scrollHeight, behavior });
    }
    setUnreadCount(0);
  }

  // Track scroll position to know if user is pinned to the latest message
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || loading) return;
    function onScroll() {
      if (!el) return;
      const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
      const near = distance < 80;
      atBottomRef.current = near;
      setAtBottom(near);
      if (near) setUnreadCount(0);
    }
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, [loading]);

  // Initial open: instant snap. New messages: smooth scroll only if pinned to bottom (or it's mine).
  useEffect(() => {
    if (loading) return;
    const el = scrollRef.current;
    if (!el) return;

    if (!didInitialScrollRef.current && messages.length > 0) {
      // Treat cached messages as the baseline so reopening the chat (or an
      // immediate refetch that replays the same rows) doesn't inflate unread.
      seedSeen(seenIdsRef.current, messages);

      // Compute first-unread inline (avoid relying on memo timing).
      let firstUnread = -1;
      if (initialReadAt !== null && meId) {
        for (let i = 0; i < messages.length; i++) {
          if (messages[i].user_id === meId) continue;
          if (!isReadThrough(initialReadAt, messages[i].created_at)) {
            firstUnread = i;
            break;
          }
        }
      }
      const targetIdx =
        firstUnread >= 0 && !firstUnreadScrolledRef.current ? firstUnread : messages.length - 1;
      const align: "center" | "end" =
        firstUnread >= 0 && !firstUnreadScrolledRef.current ? "center" : "end";
      if (firstUnread >= 0) firstUnreadScrolledRef.current = true;
      if (firstUnread < 0) setUnreadCount(0);
      const snap = () => rowVirtualizer.scrollToIndex(targetIdx, { align, behavior: "auto" });
      requestAnimationFrame(() => {
        snap();
        requestAnimationFrame(() => {
          snap();
          didInitialScrollRef.current = true;
        });
      });
      return;
    }

    const { newMessages } = reconcileUnread(seenIdsRef.current, messages, meId);
    if (newMessages.length === 0) return;

    const newest = newMessages[newMessages.length - 1];
    const mine = newest.user_id === meId;

    if (mine || atBottomRef.current) {
      requestAnimationFrame(() => {
        rowVirtualizer.scrollToIndex(messages.length - 1, { align: "end", behavior: "smooth" });
      });
      setUnreadCount(0);
    } else {
      // SINGLE SOURCE OF TRUTH (matches useSessionsUnread): count messages
      // newer than my last_read_at, excluding mine + system. Derived — not
      // incremented — so the in-chat pill can never drift from the list badge.
      let n = 0;
      for (const m of messages as any[]) {
        if (m.user_id === meId) continue;
        if (m.kind === "system") continue;
        if (m.deleted_at) continue;
        if (!isReadThrough(initialReadAt, m.created_at)) n++;
      }
      setUnreadCount(n);
    }
  }, [loading, messages, meId, rowVirtualizer, initialReadAt]);

  const reactionsByMsg = useMemo(() => {
    const m = new Map<string, Reaction[]>();
    for (const r of reactions) {
      const arr = m.get(r.message_id) ?? [];
      arr.push(r);
      m.set(r.message_id, arr);
    }
    return m;
  }, [reactions]);

  const lastMyMsgId = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].user_id === meId) return messages[i].id;
    }
    return null;
  }, [messages, meId]);

  // First unread index (from someone else, after my prior last_read_at).
  const firstUnreadIdx = useMemo(() => {
    if (initialReadAt === null || !meId) return -1;
    for (let i = 0; i < messages.length; i++) {
      const m = messages[i];
      if (m.user_id === meId) continue;
      if (!isReadThrough(initialReadAt, m.created_at)) return i;
    }
    return -1;
  }, [messages, initialReadAt, meId]);

  const readersByMsg = useMemo(() => {
    if (!meId) return new Map<string, Profile[]>();
    const out = new Map<string, Profile[]>();
    if (!lastMyMsgId) return out;
    const last = messages.find((m) => m.id === lastMyMsgId);
    if (!last) return out;
    const readers: Profile[] = [];
    for (const [uid, lastReadAt] of Object.entries(reads)) {
      if (uid === meId) continue;
      if (isReadThrough(lastReadAt, last.created_at)) {
        const p = profileCache.current.get(uid);
        if (p) readers.push(p);
      }
    }
    out.set(lastMyMsgId, readers);
    return out;
  }, [reads, messages, lastMyMsgId, meId]);

  const typingNow = useMemo(() => {
    const now = Date.now();
    return Object.values(typingUsers)
      .filter((t) => t.until > now)
      .map((t) => t.name);
  }, [typingUsers]);

  function broadcastTyping() {
    if (!channelRef.current || !meId) return;
    const now = Date.now();
    if (now - lastTypingSentRef.current < 1500) return;
    lastTypingSentRef.current = now;
    channelRef.current.send({
      type: "broadcast",
      event: "typing",
      payload: { user_id: meId, name: meName },
    });
  }

  function updateTextMessage(target: Msg, changes: Partial<Msg>) {
    setMessages((prev) =>
      prev.map((message) =>
        message.id === target.id && message.user_id === target.user_id
          ? { ...message, ...changes }
          : message,
      ),
    );
  }

  function markTextMessageSent(target: Msg, row?: Record<string, unknown>) {
    setMessages((prev) => {
      const index = prev.findIndex(
        (message) => message.id === target.id && message.user_id === target.user_id,
      );
      const current = index >= 0 ? prev[index] : target;
      const confirmed: Msg = {
        ...current,
        ...(row as Partial<Msg> | undefined),
        profiles: profileCache.current.get(target.user_id) ?? current.profiles ?? null,
        pending: false,
        failed: false,
        deliveryUnknown: false,
      };
      if (index < 0) return [...prev, confirmed];
      const next = prev.slice();
      next[index] = confirmed;
      return next;
    });
  }

  async function reconcileTextMessage(target: Msg): Promise<"confirmed" | "absent" | "unavailable" | "mismatch"> {
    try {
      const { data: row, error } = await supabase
        .from("session_chat_messages")
        .select("id, session_id, user_id, body, media_url, kind, duration_ms, media_width, media_height, deleted_at, created_at, reply_to_id")
        .eq("id", target.id)
        .eq("session_id", sessionId)
        .eq("user_id", target.user_id)
        .maybeSingle();
      if (error) return "unavailable";
      if (!row) return "absent";
      const matchesIntent =
        row.id === target.id &&
        row.session_id === sessionId &&
        row.user_id === target.user_id &&
        row.kind === target.kind &&
        row.body === target.body &&
        (row.reply_to_id ?? null) === (target.reply_to_id ?? null);
      if (!matchesIntent) return "mismatch";
      markTextMessageSent(target, row as unknown as Record<string, unknown>);
      return "confirmed";
    } catch {
      return "unavailable";
    }
  }

  async function deliverTextMessage(target: Msg, lockComposer: boolean) {
    const attempt = (textSendAttemptRef.current.get(target.id) ?? 0) + 1;
    textSendAttemptRef.current.set(target.id, attempt);
    const isCurrentAttempt = () => textSendAttemptRef.current.get(target.id) === attempt;
    const previousTimer = textSendTimerRef.current.get(target.id);
    if (previousTimer) clearTimeout(previousTimer);

    const composerToken = lockComposer ? ++composerSendTokenRef.current : null;
    if (lockComposer) setSending(true);
    const releaseComposer = () => {
      if (composerToken !== null && composerSendTokenRef.current === composerToken) {
        setSending(false);
      }
    };
    const timer = setTimeout(() => {
      if (textSendTimerRef.current.get(target.id) === timer) {
        textSendTimerRef.current.delete(target.id);
      }
      if (!isCurrentAttempt()) return;
      updateTextMessage(target, { pending: false, failed: false, deliveryUnknown: true });
      releaseComposer();
    }, CHAT_TEXT_SEND_UNCONFIRMED_MS);
    textSendTimerRef.current.set(target.id, timer);

    const clearOwnTimer = () => {
      if (textSendTimerRef.current.get(target.id) === timer) {
        clearTimeout(timer);
        textSendTimerRef.current.delete(target.id);
      }
    };

    try {
      const { error } = await supabase.from("session_chat_messages").insert({
        id: target.id,
        session_id: sessionId,
        user_id: target.user_id,
        body: target.body,
        kind: "text",
        reply_to_id: target.reply_to_id ?? null,
      });

      if (!error) {
        if (isCurrentAttempt()) {
          markTextMessageSent(target);
          textSendAttemptRef.current.delete(target.id);
        }
        return;
      }

      if (error.code === "23505") {
        const outcome = await reconcileTextMessage(target);
        if (outcome === "confirmed") {
          if (isCurrentAttempt()) textSendAttemptRef.current.delete(target.id);
        } else if (isCurrentAttempt()) {
          updateTextMessage(target, { pending: false, failed: false, deliveryUnknown: true });
        }
        return;
      }

      if (isCurrentAttempt()) {
        updateTextMessage(target, { pending: false, failed: true, deliveryUnknown: false });
        textSendAttemptRef.current.delete(target.id);
        toast.error(error.message);
      }
    } catch {
      const outcome = await reconcileTextMessage(target);
      if (outcome === "confirmed") {
        if (isCurrentAttempt()) textSendAttemptRef.current.delete(target.id);
        return;
      }
      if (isCurrentAttempt()) {
        updateTextMessage(target, { pending: false, failed: false, deliveryUnknown: true });
      }
    } finally {
      clearOwnTimer();
      releaseComposer();
    }
  }

  async function send() {
    const body = text.trim();
    if (!body || !meId || sending) return;
    const id = crypto.randomUUID();
    const currentReplyTo = replyTo?.id ?? null;
    const optimistic: Msg = {
      id,
      session_id: sessionId,
      user_id: meId,
      body,
      media_url: null,
      kind: "text",
      duration_ms: null,
      media_width: null,
      media_height: null,
      deleted_at: null,
      created_at: new Date().toISOString(),
      reply_to_id: currentReplyTo,
      profiles: profileCache.current.get(meId) ?? { display_name: meName, avatar_url: null },
      pending: true,
    };
    setMessages((prev) => [...prev, optimistic]);
    setText("");
    setReplyTo(null);
    await deliverTextMessage(optimistic, true);
  }

  async function retryTextMessage(messageId: string) {
    const target = messages.find((message) => message.id === messageId);
    if (!target || !meId || !target.body || target.user_id !== meId || target.kind !== "text") return;
    updateTextMessage(target, { pending: true, failed: false, deliveryUnknown: false });
    await deliverTextMessage(target, false);
  }

  const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
  const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

  async function sendImage(file: File, retryId?: string) {
    if (!meId) return;
    // Client-side validation
    const type = file.type || "";
    if (!ALLOWED_IMAGE_TYPES.includes(type)) {
      toast.error("Unsupported image type. Use JPG, PNG, WEBP or GIF.");
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      toast.error("Image too large (max 8MB)");
      return;
    }
    if (file.size === 0) {
      toast.error("Image is empty");
      return;
    }

    const ext = (type.split("/")[1] ?? "jpg").replace("jpeg", "jpg");
    const path = `${sessionId}/${meId}/${crypto.randomUUID()}.${ext}`;

    // Read dimensions
    const dims = await new Promise<{ w: number; h: number }>((resolve) => {
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = () => {
        URL.revokeObjectURL(url);
        resolve({ w: img.naturalWidth, h: img.naturalHeight });
      };
      img.onerror = () => resolve({ w: 0, h: 0 });
      img.src = url;
    });

    const fail = (reason: string) => {
      toast.error(reason);
      setFailedUploads((prev) => {
        const id = retryId ?? crypto.randomUUID();
        const next = prev.filter((u) => u.id !== id);
        return [...next, { id, file, reason }];
      });
    };

    const up = await supabase.storage.from("chat-media").upload(path, file, { contentType: type });
    if (up.error) return fail(up.error.message);

    const { data: signed, error: signErr } = await supabase.storage
      .from("chat-media")
      .createSignedUrl(path, 60) // path carrier only; viewers re-sign at render time under storage RLS
    if (signErr || !signed) return fail(signErr?.message ?? "Could not sign media URL");

    const currentReplyTo = replyTo?.id ?? null;
    setReplyTo(null);
    const { error } = await supabase.from("session_chat_messages").insert({
      session_id: sessionId,
      user_id: meId,
      kind: "image",
      media_url: signed.signedUrl,
      media_width: dims.w,
      media_height: dims.h,
      reply_to_id: currentReplyTo,
    });
    if (error) return fail(error.message);

    // Success — clear retry entry
    if (retryId) setFailedUploads((prev) => prev.filter((u) => u.id !== retryId));
  }

  const ALLOWED_VIDEO_TYPES = ["video/mp4", "video/webm", "video/quicktime"];
  const MAX_VIDEO_BYTES = 25 * 1024 * 1024;

  async function sendVideo(file: File) {
    if (!meId) return;
    const type = file.type || "";
    if (!ALLOWED_VIDEO_TYPES.includes(type)) {
      toast.error("Unsupported video type. Use MP4, WebM, or MOV.");
      return;
    }
    if (file.size > MAX_VIDEO_BYTES) {
      toast.error("Video too large (max 25MB)");
      return;
    }
    if (file.size === 0) {
      toast.error("Video is empty");
      return;
    }
    const ext = type === "video/quicktime" ? "mov" : type === "video/webm" ? "webm" : "mp4";
    const path = `${sessionId}/${meId}/${crypto.randomUUID()}.${ext}`;
    const up = await supabase.storage.from("chat-media").upload(path, file, { contentType: type });
    if (up.error) {
      toast.error(up.error.message);
      return;
    }
    const { data: signed, error: signErr } = await supabase.storage
      .from("chat-media")
      .createSignedUrl(path, 60);
    if (signErr || !signed) {
      toast.error(signErr?.message ?? "Could not sign video URL");
      return;
    }
    const currentReplyTo = replyTo?.id ?? null;
    setReplyTo(null);
    const { error } = await supabase.from("session_chat_messages").insert({
      session_id: sessionId,
      user_id: meId,
      kind: "video" as any,
      media_url: signed.signedUrl,
      reply_to_id: currentReplyTo,
    });
    if (error) toast.error(error.message);
  }

  async function sendVoice(blob: Blob, durationMs: number) {
    if (!meId) return;
    const path = `${sessionId}/${meId}/${crypto.randomUUID()}.webm`;
    const up = await supabase.storage
      .from("chat-media")
      .upload(path, blob, { contentType: "audio/webm" });
    if (up.error) {
      toast.error(up.error.message);
      return;
    }
    const { data: signed, error: signErr } = await supabase.storage
      .from("chat-media")
      .createSignedUrl(path, 60) // path carrier only; viewers re-sign at render time under storage RLS
    if (signErr || !signed) {
      toast.error(signErr?.message ?? "Could not sign media URL");
      return;
    }
    const currentReplyTo = replyTo?.id ?? null;
    setReplyTo(null);
    const { error } = await supabase.from("session_chat_messages").insert({
      session_id: sessionId,
      user_id: meId,
      kind: "voice",
      media_url: signed.signedUrl,
      duration_ms: Math.round(durationMs),
      reply_to_id: currentReplyTo,
    });
    if (error) toast.error(error.message);
  }

  async function toggleReaction(messageId: string, emoji: string) {
    if (!meId) return;
    // DM-parity: one reaction per user per message. Picking the same emoji
    // toggles it off; picking a different emoji replaces the previous one.
    const mine = reactions.filter((r) => r.message_id === messageId && r.user_id === meId);
    const sameEmoji = mine.find((r) => r.emoji === emoji);
    if (sameEmoji) {
      await supabase.from("session_chat_reactions").delete().eq("id", sameEmoji.id);
      return;
    }
    if (mine.length) {
      // Remove the user's previous reaction(s) on this message before adding the new one.
      await supabase
        .from("session_chat_reactions")
        .delete()
        .eq("message_id", messageId)
        .eq("user_id", meId);
    }
    await supabase
      .from("session_chat_reactions")
      .insert({ message_id: messageId, user_id: meId, emoji });
  }

  async function softDelete(id: string) {
    const { error } = await supabase.rpc("host_delete_message", { _message_id: id });
    if (error) toast.error(error.message);
  }

  const isLive = sessionMeta.status === "live";
  const startMs = sessionMeta.start_at ? new Date(sessionMeta.start_at).getTime() : null;
  const diffMs = startMs ? startMs - now : null;
  const countdown = formatCountdown(diffMs);

  // Closing-grace state — combines DB-driven chat lifecycle with the live
  // 3h auto-lock window so the banner counts down even before cron runs.
  const endMsLive = sessionMeta.end_at
    ? new Date(sessionMeta.end_at).getTime()
    : startMs
      ? startMs + 3 * 60 * 60 * 1000
      : 0;
  const unlockUntilMs = sessionMeta.chat_unlocked_until
    ? new Date(sessionMeta.chat_unlocked_until).getTime()
    : 0;
  const autoLockMs = endMsLive > 0 ? endMsLive + CHAT_GRACE_MS : 0;
  const effectiveCloseAtMs = Math.max(autoLockMs, unlockUntilMs);
  const isCancelled = sessionMeta.status === "cancelled" || sessionMeta.chat_status === "cancelled";
  const isHostLocked = sessionMeta.chat_status === "locked" || sessionMeta.chat_read_only;
  const isPastLive =
    isCancelled ||
    sessionMeta.status === "completed" ||
    sessionMeta.chat_status === "ended" ||
    (effectiveCloseAtMs > 0 && now > effectiveCloseAtMs);
  const chatCloseAtMs = effectiveCloseAtMs > 0 ? effectiveCloseAtMs : null;
  const graceMsLeft = chatCloseAtMs != null ? chatCloseAtMs - now : null;
  const inGrace =
    !isCancelled &&
    !isHostLocked &&
    graceMsLeft != null &&
    graceMsLeft > 0 &&
    endMsLive > 0 &&
    now > endMsLive;
  const readOnly = isHostLocked || isCancelled || (isPastLive && !inGrace);
  const { register: registerSeen, retry: retryVisibleRead } = useVisibleChatRead(
    allowed && !loading && !readOnly && initialReadAt !== null ? `session:${sessionId}` : null,
    meId,
    async (at) => {
      if (!meId) return;
      const { error } = await supabase.from("session_chat_reads").upsert(
        { session_id: sessionId, user_id: meId, last_read_at: at },
        { onConflict: "session_id,user_id" },
      );
      if (error) throw new Error("Read acknowledgement unavailable");
    },
  );
  const closingReason: "ended" | "cancelled" | "locked" = isCancelled
    ? "cancelled"
    : sessionMeta.chat_status === "locked"
      ? "locked"
      : "ended";

  // Messages / reactions / reads / typing channel — keyed on readOnly so a
  // host reopen instantly re-subscribes and players who loaded the page
  // while locked go live the moment chat reopens, with no refresh.
  useEffect(() => {
    if (!sessionId || !meId || allowed !== true || readOnly) return;

    let cancelled = false;

    // Refetch latest messages so anyone who was offline / locked-at-mount
    // sees everything sent meanwhile when the socket comes back up. Also
    // called on Realtime resubscribe and `online` events to recover from
    // brief network drops without requiring a manual refresh.
    const resyncMessages = async () => {
      const { data: msgs } = await supabase
        .from("session_chat_messages")
        .select(
          "id, session_id, user_id, body, media_url, kind, duration_ms, media_width, media_height, deleted_at, created_at, reply_to_id",
        )
        .eq("session_id", sessionId)
        .order("created_at", { ascending: true })
        .limit(200);
      if (cancelled) return;
      const ids = Array.from(new Set((msgs ?? []).map((m: any) => m.user_id)));
      const missing = ids.filter((id) => !profileCache.current.has(id));
      if (missing.length) {
        const { data: profs } = await supabase
          .from("profiles")
          .select("id, display_name, avatar_url, display_tier, is_verified")
          .in("id", missing);
        for (const p of (profs ?? []) as any[]) {
          profileCache.current.set(p.id, {
            display_name: p.display_name,
            avatar_url: p.avatar_url,
            display_tier: p.display_tier ?? null,
            is_verified: !!p.is_verified,
          });
        }
      }
      if (cancelled) return;
      const hydrated = (msgs ?? []).map((m: any) => ({
        ...m,
        profiles: profileCache.current.get(m.user_id) ?? null,
      })) as Msg[];
      setMessages((prev) => {
        // Preserve still-pending/failed/uncertain rows + any local-only rows
        // (e.g. realtime INSERTs that arrived after our select snapshot).
        const knownIds = new Set(hydrated.map((h) => h.id));
        const extras = prev.filter(
          (p) =>
            !knownIds.has(p.id) &&
            (p.pending || p.failed || p.deliveryUnknown || p.id.startsWith("temp-") || p.id.startsWith("tmp_")),
        );
        // Client ID dedupe: ensure no duplicate IDs exist
        const seen = new Set<string>();
        const merged: Msg[] = [];
        for (const item of [...hydrated, ...extras]) {
          if (!seen.has(item.id)) {
            seen.add(item.id);
            merged.push(item);
          }
        }
        return merged;
      });
    };

    void resyncMessages();

    let ch: ReturnType<typeof supabase.channel> | null = null;
    try {
      const chTopic = `session-chat-${sessionId}-${Math.random().toString(36).slice(2, 10)}`;
      ch = supabase.channel(chTopic, { config: { presence: { key: meId } } });

      ch.on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "session_chat_messages",
          filter: `session_id=eq.${sessionId}`,
        },
        async (payload) => {
          const m = payload.new as Msg;
          let prof = profileCache.current.get(m.user_id) ?? null;
          if (!prof) {
            const { data: p } = await supabase
              .from("profiles")
              .select("display_name, avatar_url, display_tier, is_verified")
              .eq("id", m.user_id)
              .maybeSingle();
            prof = (p as Profile | null) ?? null;
            if (prof) profileCache.current.set(m.user_id, prof);
          }
          setMessages((prev) => {
            if (m.session_id !== sessionId) return prev;
            const existingIndex = prev.findIndex((message) => message.id === m.id);
            if (existingIndex >= 0) {
              const existing = prev[existingIndex];
              if (existing.user_id !== m.user_id) return prev;
              const next = prev.slice();
              next[existingIndex] = {
                ...existing,
                ...m,
                profiles: prof ?? existing.profiles ?? null,
                pending: false,
                failed: false,
                deliveryUnknown: false,
              };
              return next;
            }
            return [...prev, { ...m, profiles: prof }];
          });
        },
      );

      ch.on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "session_chat_messages",
          filter: `session_id=eq.${sessionId}`,
        },
        (payload) => {
          const m = payload.new as Msg;
          setMessages((prev) =>
            prev.map((x) => (x.id === m.id ? { ...x, ...m, profiles: x.profiles } : x)),
          );
        },
      );

      ch.on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "session_chat_reactions" },
        (payload) => {
          const r = payload.new as Reaction;
          setReactions((prev) => (prev.some((x) => x.id === r.id) ? prev : [...prev, r]));
        },
      );
      ch.on(
        "postgres_changes",
        { event: "DELETE", schema: "public", table: "session_chat_reactions" },
        (payload) => {
          const r = payload.old as Reaction;
          setReactions((prev) => prev.filter((x) => x.id !== r.id));
        },
      );

      ch.on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "session_chat_reads",
          filter: `session_id=eq.${sessionId}`,
        },
        (payload) => {
          const r = (payload.new ?? payload.old) as {
            user_id: string;
            last_read_at: string;
          } | null;
          if (!r) return;
          setReads((prev) => ({ ...prev, [r.user_id]: latestReadCursor(prev[r.user_id] ?? null, r.last_read_at) ?? prev[r.user_id] }));
        },
      );

      ch.on("broadcast", { event: "typing" }, (payload) => {
        const { user_id, name } = payload.payload as { user_id: string; name: string };
        if (user_id === meId) return;
        setTypingUsers((prev) => ({ ...prev, [user_id]: { name, until: Date.now() + 3500 } }));
      });

      // Auto-resync after the realtime socket recovers (Supabase will call
      // the subscribe callback again on reconnection).
      safeSubscribe(ch, (status) => {
        if (!cancelled && status === "SUBSCRIBED") {
          retryVisibleRead();
          void resyncMessages();
        }
      });
      channelRef.current = ch;
    } catch {
      channelRef.current = null;
    }

    // Network-aware resync: if the browser briefly drops offline, resync as
    // soon as we're back online (covers cases where the socket stays open
    // but missed inserts during the gap).
    const onOnline = () => {
      void resyncMessages();
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") void resyncMessages();
    };
    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      cancelled = true;
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVisible);
      if (ch) {
        safeRemoveChannel(ch);
      }
      if (channelRef.current === ch) channelRef.current = null;
    };
  }, [sessionId, meId, allowed, readOnly, retryVisibleRead]);

  // Subscribe to session row changes so chat_status flips propagate instantly.
  // Toast only fires on a REAL chat_status transition — the sessions row touch
  // trigger updates many fields and would otherwise cause phantom toasts.
  useEffect(() => {
    if (!sessionId) return;
    return createSafeChannel(`session-lifecycle:${sessionId}`, (ch) =>
      ch.on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "sessions", filter: `id=eq.${sessionId}` },
        (payload) => {
          const s: any = payload.new;
          setSessionMeta((prev) => {
            const nextStatus = (s.chat_status ?? prev.chat_status) as string;
            if (prev.chat_status !== nextStatus) {
              // Respect per-user pref for system-message toasts; the durable
              // SystemRow audit entry still renders regardless.
              if (chatSystemNotifs) {
                if (nextStatus === "locked") toast("Chat locked by host");
                else if (nextStatus === "ended") toast("Session chat archived");
                else if (nextStatus === "cancelled") toast.error("Session cancelled — chat closed");
                else if (nextStatus === "active") toast.success("Chat reopened");
              }
            }
            return {
              ...prev,
              status: s.status ?? prev.status,
              chat_status: nextStatus,
              chat_read_only: !!s.chat_read_only,
              chat_locked_at: s.chat_locked_at ?? null,
              chat_archived_at: s.chat_archived_at ?? null,
              chat_ended_summary: s.chat_ended_summary ?? null,
              chat_unlocked_until: s.chat_unlocked_until ?? null,
            };
          });
        },
      ),
    );
  }, [sessionId, chatSystemNotifs]);

  async function hostLock() {
    const snap = sessionMeta;
    setSessionMeta((p) => ({
      ...p,
      chat_status: "locked",
      chat_read_only: true,
      chat_locked_at: new Date().toISOString(),
      chat_unlocked_until: null,
    }));
    const { error } = await supabase.rpc("host_lock_chat", { _session_id: sessionId });
    if (error) {
      setSessionMeta(snap);
      toast.error(error.message);
    } else {
      toast.success("Chat locked");
    }
  }
  async function hostUnlock() {
    const snap = sessionMeta;
    const until = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    setSessionMeta((p) => ({
      ...p,
      chat_status: "active",
      chat_read_only: false,
      chat_locked_at: null,
      chat_archived_at: null,
      chat_unlocked_until: until,
    }));
    const { error } = await supabase.rpc("host_unlock_chat", {
      _session_id: sessionId,
      _extend_minutes: 60,
    });
    if (error) {
      setSessionMeta(snap);
      toast.error(error.message);
    } else {
      toast.success("Chat reopened for 1h");
    }
  }
  async function hostEnd() {
    if (!confirm("End chat now? Players will only be able to read history.")) return;
    const snap = sessionMeta;
    setSessionMeta((p) => ({
      ...p,
      chat_status: "ended",
      chat_read_only: true,
      chat_locked_at: new Date().toISOString(),
    }));
    const { error } = await supabase.rpc("host_end_chat", { _session_id: sessionId });
    if (error) {
      setSessionMeta(snap);
      toast.error(error.message);
    } else {
      toast.success("Chat ended");
    }
  }

  return (
    <>
      <div
        data-tab-accent="chats"
        data-chat-detached
        className="relative flex min-h-[100dvh] flex-col bg-background"
        style={{
          // This screen opts out of the bottom tab bar (sessions_ underscore route),
          // so the composer floats above the safe area + keyboard only — NOT above
          // an imaginary tab bar. Override the global composer vars locally.
          ["--composer-offset" as any]:
            "calc(env(safe-area-inset-bottom) + var(--bottom-safe-gap) + var(--kb-inset, 0px))",
          ["--composer-clearance" as any]:
            "calc(env(safe-area-inset-bottom) + var(--bottom-safe-gap) + var(--kb-inset, 0px) + 4.5rem)",
          paddingBottom: "var(--composer-clearance)",
        }}
      >
        <header className="sticky top-0 z-20 border-b border-white/10 bg-background/85 backdrop-blur-md">
          <div className="relative px-3 pt-3 pb-2.5">
            <div className="flex items-start gap-3">
              <BackButton fallbackTo={`/sessions/${sessionId}`} />

              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.28em] text-mist">
                    {sessionMeta.isHost ? "Host room" : "Squad room"}
                  </p>
                  {sessionMeta.isHost && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[var(--gold)]/15 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.16em] text-[var(--gold)]">
                      <Crown className="h-2.5 w-2.5" /> You
                    </span>
                  )}
                </div>
                <h1 className="mt-0.5 truncate font-display text-lg font-bold text-pearl tracking-tight">
                  {sessionTitle}
                </h1>
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  {isLive ? (
                    <motion.span
                      initial={{ opacity: 0, y: -2 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="inline-flex items-center gap-1 rounded-full bg-[var(--emerald-core)]/20 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.18em] text-[var(--emerald-glow)] ring-1 ring-[var(--emerald-glow)]/30"
                    >
                      <span className="relative inline-flex h-1.5 w-1.5">
                        <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-[var(--emerald-glow)]" />
                      </span>
                      Live
                    </motion.span>
                  ) : countdown ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-white/[0.06] px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.18em] text-pearl ring-1 ring-white/10">
                      <Clock className="h-2.5 w-2.5 text-[var(--gold)]" /> {countdown}
                    </span>
                  ) : null}

                  {sessionMeta.venue_name && (
                    <span className="inline-flex max-w-[150px] items-center gap-1 truncate rounded-full bg-white/[0.04] px-2 py-0.5 text-[10px] text-mist ring-1 ring-white/10">
                      <MapPin className="h-2.5 w-2.5 shrink-0 text-[var(--emerald-glow)]" />
                      <span className="truncate">{sessionMeta.venue_name}</span>
                    </span>
                  )}

                  <span className="inline-flex items-center gap-1 rounded-full bg-white/[0.04] px-2 py-0.5 text-[10px] text-mist ring-1 ring-white/10">
                    <Users className="h-2.5 w-2.5 text-pearl" /> {sessionMeta.participants}
                  </span>
                </div>
              </div>

              <Link
                to="/sessions/$sessionId/info"
                params={{ sessionId }}
                className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl border border-[var(--gold)]/20 bg-gradient-to-br from-[var(--gold)]/[0.08] to-transparent text-[var(--gold)] backdrop-blur-xl transition active:scale-95"
                aria-label="Session info"
              >
                <DiamondIcon className="h-4 w-4" />
              </Link>
            </div>

            {/* Typing strip in header for high visibility */}
            <AnimatePresence>
              {typingNow.length > 0 && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={{ opacity: 0, height: 0 }}
                  className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-[var(--emerald-core)]/10 px-2.5 py-1 text-[10px] text-[var(--emerald-glow)]"
                >
                  <Radio className="h-3 w-3" />
                  {typingNow.slice(0, 2).join(", ")}
                  {typingNow.length > 2 ? ` +${typingNow.length - 2}` : ""} typing…
                </motion.div>
              )}
            </AnimatePresence>

            {/* Participant avatar row */}
            {participantList.length > 0 && (
              <div className="mt-2 flex items-center gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
                {participantList.slice(0, participantsVisible).map((p) => (
                  <div
                    key={p.user_id}
                    className="relative flex shrink-0 flex-col items-center gap-0.5"
                    title={p.display_name ?? "Player"}
                  >
                    <PlayerAvatar
                      userId={p.user_id}
                      avatarUrl={p.avatar_url}
                      displayName={p.display_name}
                      size={28}
                      ringClassName={
                        p.isHost
                          ? "ring-2 ring-[var(--gold)]/70 bg-[var(--gold)]/15"
                          : "ring-1 ring-white/10 bg-emerald-core/20"
                      }
                      badge={
                        p.isHost ? (
                          <span className="pointer-events-none absolute -bottom-0.5 -right-0.5 grid h-3 w-3 place-items-center rounded-full bg-[var(--gold)] text-[7px] text-onyx ring-1 ring-background">
                            <Crown className="h-2 w-2" />
                          </span>
                        ) : null
                      }
                    />
                  </div>
                ))}
                {participantList.length > participantsVisible && (
                  <button
                    type="button"
                    onClick={() => setParticipantsVisible((n) => n + 12)}
                    className="shrink-0 rounded-full bg-white/[0.06] px-2 py-1 text-[9px] font-bold text-mist transition hover:bg-white/[0.12] active:scale-95"
                    aria-label={`Show ${participantList.length - participantsVisible} more participants`}
                  >
                    +{participantList.length - participantsVisible}
                  </button>
                )}
              </div>
            )}
          </div>
        </header>

        {loading ? (
          <div className="flex-1 px-4 py-4 space-y-3" aria-busy="true" aria-label="Loading chat">
            {[
              { w: "65%", mine: false },
              { w: "40%", mine: true },
              { w: "78%", mine: false },
              { w: "55%", mine: true },
              { w: "48%", mine: false },
            ].map((r, i) => (
              <div key={i} className={cn("flex", r.mine ? "justify-end" : "justify-start")}>
                <div
                  className={cn(
                    "relative h-9 overflow-hidden rounded-2xl",
                    r.mine
                      ? "bg-gradient-to-r from-[var(--emerald-core)]/30 to-[var(--emerald-glow)]/20"
                      : "bg-white/[0.06]",
                  )}
                  style={{ width: r.w }}
                >
                  <Shimmer />
                </div>
              </div>
            ))}
          </div>
        ) : allowed === false ? (
          <div className="m-5 flex flex-col items-center gap-3 rounded-2xl border border-border bg-card p-8 text-center">
            <Lock className="h-6 w-6 text-emerald-core" />
            <p className="font-display text-lg font-bold text-pearl">
              {closedReason === "cancelled"
                ? "Chat closed — session cancelled"
                : closedReason === "ended"
                  ? "Chat closed — session ended"
                  : "Players only"}
            </p>
            <p className="text-sm text-mist">
              {closedReason === "cancelled"
                ? `This session was cancelled${chatCloseAtMs ? ` and the chat closed at ${formatCloseAt(chatCloseAtMs)}` : ""}. New messages are no longer accepted.`
                : closedReason === "ended"
                  ? `This session has ended${chatCloseAtMs ? ` and the chat closed at ${formatCloseAt(chatCloseAtMs)}` : ""}. The conversation is read-only history now.`
                  : "Join this session to unlock its chat with the rest of the players."}
            </p>
            <Link
              to="/sessions/$sessionId"
              params={{ sessionId }}
              className="mt-2 rounded-full bg-gradient-emerald px-5 py-2 text-[11px] font-bold uppercase tracking-[0.22em] text-primary-foreground shadow-emerald-soft"
            >
              Back to session
            </Link>
          </div>
        ) : (
          <>
            {readOnly && (
              <div
                role="status"
                aria-live="polite"
                className={cn(
                  "mx-4 mt-3 flex flex-col gap-1 rounded-2xl border border-[var(--emerald-core)]/20 bg-gradient-to-br from-[var(--emerald-core)]/[0.06] to-white/[0.02] px-3 py-2.5 text-center",
                  motionReduced ? "shadow-none" : "shadow-[0_0_30px_-15px_rgba(16,185,129,0.4)]",
                )}
              >
                <span className="inline-flex items-center justify-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.22em] text-pearl">
                  <Lock className="h-3 w-3 text-[var(--emerald-glow)]" />
                  {closingReason === "cancelled"
                    ? "Session cancelled • Chat closed"
                    : closingReason === "locked"
                      ? "Chat locked by host"
                      : "Session ended • Chat archived for squad history"}
                </span>
                {chatCloseAtMs != null && closingReason !== "locked" && (
                  <span className="text-[11px] text-mist">
                    Closed at {formatCloseAt(chatCloseAtMs)}
                  </span>
                )}
                {sessionMeta.chat_ended_summary && (
                  <div className="mt-1 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-[11px] text-mist">
                    <DiamondIcon className="mr-1 inline h-3 w-3 text-[var(--gold)]" />
                    {sessionMeta.chat_ended_summary.players ?? 0} players •{" "}
                    {sessionMeta.chat_ended_summary.messages ?? 0} messages
                    {sessionMeta.chat_ended_summary.peak_hour ? (
                      <> • peak {sessionMeta.chat_ended_summary.peak_hour}</>
                    ) : null}
                    {sessionMeta.chat_ended_summary.closing_line && (
                      <p className="mt-1 italic text-pearl/80">
                        {sessionMeta.chat_ended_summary.closing_line}
                      </p>
                    )}
                  </div>
                )}
                {sessionMeta.isHost &&
                  (closingReason === "locked" || closingReason === "ended") && (
                    <button
                      type="button"
                      onClick={hostUnlock}
                      className="mx-auto mt-1 inline-flex items-center gap-1.5 rounded-full border border-[var(--emerald-core)]/40 bg-[var(--emerald-core)]/10 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-[var(--emerald-glow)] transition hover:bg-[var(--emerald-core)]/20"
                    >
                      <Unlock className="h-3 w-3" /> Reopen for 1h
                    </button>
                  )}
              </div>
            )}
            {sessionMeta.isHost && !readOnly && (
              <div className="mx-4 mt-3 flex items-center justify-end gap-1.5">
                <button
                  type="button"
                  onClick={hostLock}
                  className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-mist transition hover:text-pearl"
                  aria-label="Lock chat now"
                >
                  <Lock className="h-3 w-3" /> Lock
                </button>
                <button
                  type="button"
                  onClick={hostEnd}
                  className="inline-flex items-center gap-1 rounded-full border border-[var(--gold)]/30 bg-[var(--gold)]/[0.08] px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-[var(--gold)] transition hover:bg-[var(--gold)]/[0.14]"
                  aria-label="End chat"
                >
                  <ShieldAlert className="h-3 w-3" /> End chat
                </button>
              </div>
            )}
            {inGrace && chatCloseAtMs != null && (
              <div
                role="status"
                aria-live="polite"
                className="mx-4 mt-3 flex flex-col gap-0.5 rounded-2xl border border-[var(--gold)]/30 bg-[var(--gold)]/[0.08] px-3 py-2 text-center"
              >
                <span className="text-[10px] font-bold uppercase tracking-[0.22em] text-[var(--gold)]">
                  {closingReason === "cancelled"
                    ? "Session cancelled — chat closing soon"
                    : "Session ended — chat closing soon"}
                </span>
                <span className="text-[11px] text-pearl">
                  Chat closes in{" "}
                  <span className="font-bold text-[var(--gold)]">
                    {formatGraceCountdown(graceMsLeft ?? 0)}
                  </span>
                  {" · "}
                  <span className="text-mist">at {formatCloseAt(chatCloseAtMs)}</span>
                </span>
              </div>
            )}
            <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-4">
              {messages.length === 0 ? (
                <div className="mt-12 mx-auto max-w-sm rounded-3xl border border-white/10 bg-gradient-to-br from-white/[0.04] to-transparent backdrop-blur-xl px-6 py-10 text-center">
                  <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br from-[var(--emerald-core)]/40 to-[var(--gold)]/20 glow-emerald-sm">
                    <Radio className="h-6 w-6 text-pearl" />
                  </div>
                  <h3 className="mt-4 font-display text-xl text-pearl">The room is open.</h3>
                  <p className="mt-1 text-sm text-mist">
                    Drop a salam, share the game plan, or fire a voice note to ignite the squad.
                  </p>
                </div>
              ) : (
                <div
                  style={{
                    height: `${rowVirtualizer.getTotalSize()}px`,
                    width: "100%",
                    position: "relative",
                  }}
                >
                  {rowVirtualizer.getVirtualItems().map((virtualRow) => {
                    const m = messages[virtualRow.index];
                    if (!m) return null;
                    const mine = m.user_id === meId;
                    const prev = messages[virtualRow.index - 1];
                    const next = messages[virtualRow.index + 1];
                    const showHeader =
                      !prev ||
                      prev.user_id !== m.user_id ||
                      prev.kind === "system" ||
                      !isSameLocalDay(prev.created_at, m.created_at);
                    const showAvatar =
                      !next ||
                      next.user_id !== m.user_id ||
                      next.kind === "system" ||
                      !isSameLocalDay(next.created_at, m.created_at);
                    const showDay = !prev || !isSameLocalDay(prev.created_at, m.created_at);
                    const rx = reactionsByMsg.get(m.id) ?? [];
                    const readers = readersByMsg.get(m.id) ?? [];
                    const quotedRaw = m.reply_to_id
                      ? messages.find((x) => x.id === m.reply_to_id)
                      : null;
                    const quoted: QuoteSource | null = quotedRaw
                      ? {
                          id: quotedRaw.id,
                          user_id: quotedRaw.user_id,
                          body: quotedRaw.body,
                          kind: quotedRaw.kind,
                          authorName: quotedRaw.profiles?.display_name ?? null,
                        }
                      : null;
                    return (
                      <div
                        key={virtualRow.key}
                        data-index={virtualRow.index}
                        ref={(element) => {
                          rowVirtualizer.measureElement(element);
                          registerSeen(element, { id: m.id, created_at: m.created_at, sender_id: m.user_id,
                            eligible: !m.deleted_at && m.kind !== "system" && !m.pending && !m.failed && !m.deliveryUnknown });
                        }}
                        style={{
                          position: "absolute",
                          top: 0,
                          left: 0,
                          width: "100%",
                          transform: `translateY(${virtualRow.start}px)`,
                        }}
                      >
                        {showDay && <DateDivider label={formatDayLabel(m.created_at)} />}
                        {virtualRow.index === firstUnreadIdx && (
                          <div className="my-2 flex items-center gap-2 px-1">
                            <span className="h-px flex-1 bg-emerald-glow/30" />
                            <span className="rounded-full bg-emerald-core/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.18em] text-emerald-glow ring-1 ring-emerald-glow/30">
                              New messages
                            </span>
                            <span className="h-px flex-1 bg-emerald-glow/30" />
                          </div>
                        )}
                        {m.kind === "system" ? (
                          <SystemRow body={m.body} createdAt={m.created_at} />
                        ) : (
                          <ChatBubble
                            variant="group"
                            msg={m}
                            mine={mine}
                            showHeader={showHeader}
                            showAvatar={showAvatar}
                            reactions={rx}
                            meId={meId}
                            readers={readers}
                            quoted={quoted}
                            canDelete={mine || sessionMeta.isHost}
                            readOnly={readOnly}
                            pickerOpen={pickerFor === m.id}
                            onOpenPicker={() => setPickerFor(m.id)}
                            onClosePicker={() => setPickerFor(null)}
                            onPickEmoji={(emoji) => {
                              setPickerFor(null);
                              void toggleReaction(m.id, emoji);
                            }}
                            onToggleReaction={(emoji) =>
                              readOnly ? undefined : void toggleReaction(m.id, emoji)
                            }
                            onDelete={() => softDelete(m.id)}
                            onReply={() =>
                              setReplyTo({
                                id: m.id,
                                user_id: m.user_id,
                                body: m.body,
                                kind: m.kind,
                                authorName: m.profiles?.display_name ?? null,
                              })
                            }
                            onRetry={m.failed || m.deliveryUnknown ? () => void retryTextMessage(m.id) : undefined}
                            onJumpToQuoted={quoted ? () => jumpToMessage(quoted.id) : undefined}
                            bubbleRef={(el) => {
                              if (el) msgRefs.current.set(m.id, el);
                              else msgRefs.current.delete(m.id);
                            }}
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
              <TypingDots names={typingNow} />
            </div>

            <AnimatePresence>
              {!atBottom && (
                <motion.div
                  initial={{ opacity: 0, y: 8, scale: 0.95 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 8, scale: 0.95 }}
                  className="fixed left-1/2 z-30 flex -translate-x-1/2 items-center gap-1.5 transition-[bottom] duration-300 ease-[var(--ease-spring)]"
                  style={{ bottom: "calc(var(--composer-offset) + 4.75rem)" }}
                >
                  <button
                    type="button"
                    onClick={() => scrollToBottom("smooth")}
                    className="flex items-center gap-2 rounded-full border border-white/10 bg-onyx/80 px-4 py-2 text-[11px] font-bold uppercase tracking-[0.18em] text-pearl shadow-2xl backdrop-blur-xl"
                    aria-label="Scroll to newest message"
                  >
                    <ArrowDown className="h-3.5 w-3.5 text-[var(--emerald-glow)]" />
                    {unreadCount > 0 ? (
                      <>
                        <span>{unreadCount} new</span>
                        <span className="grid h-4 min-w-4 place-items-center rounded-full bg-gradient-to-br from-[var(--emerald-core)] to-[var(--gold)] px-1 text-[9px] font-bold text-onyx">
                          {unreadCount}
                        </span>
                      </>
                    ) : (
                      "Jump to latest"
                    )}
                  </button>
                  <UnreadHelpButton count={unreadCount} />
                </motion.div>
              )}
            </AnimatePresence>

            {failedUploads.length > 0 && (
              <div
                className="fixed inset-x-0 z-30 mx-3 space-y-1.5 transition-[bottom] duration-300 ease-[var(--ease-spring)]"
                style={{ bottom: "calc(var(--composer-offset) + 4rem)" }}
              >
                {failedUploads.map((u) => (
                  <div
                    key={u.id}
                    className="flex items-center gap-2 rounded-2xl border border-red-500/30 bg-red-500/10 px-3 py-2 backdrop-blur-xl"
                  >
                    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-red-500/20 text-[10px] font-bold text-red-200">
                      !
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[11px] font-bold text-pearl">
                        Image upload failed
                      </p>
                      <p className="truncate text-[10px] text-mist">{u.reason}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void sendImage(u.file, u.id)}
                      className="rounded-full bg-gradient-emerald px-3 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-primary-foreground"
                    >
                      Retry
                    </button>
                    <button
                      type="button"
                      onClick={() => setFailedUploads((prev) => prev.filter((x) => x.id !== u.id))}
                      className="rounded-full px-2 py-1 text-[10px] text-mist"
                      aria-label="Dismiss"
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>
            )}

            {readOnly ? (
              <div
                className="fixed inset-x-0 z-30 bg-background/90 px-3 pt-2 backdrop-blur-md transition-[bottom] duration-300 ease-[var(--ease-spring)]"
                // Nav-less route: dock flush to the screen edge (keyboard lift
                // only) and pad for the home indicator INSIDE the bar, so no
                // message ever shows through a strip beneath the composer.
                style={{
                  bottom: "var(--kb-inset, 0px)",
                  paddingBottom: "max(env(safe-area-inset-bottom, 0px), 0.75rem)",
                }}
              >
                {/* Soft divider fade above so messages breathe into the bar */}
                <div
                  aria-hidden
                  className="pointer-events-none absolute inset-x-0 -top-6 h-6"
                  style={{
                    background:
                      "linear-gradient(to top, color-mix(in oklab, var(--background) 85%, transparent), transparent)",
                  }}
                />
                <div className="flex items-center justify-center gap-2 rounded-2xl border border-white/10 bg-onyx/90 px-4 py-3 text-center text-[11px] font-bold uppercase tracking-[0.22em] text-mist shadow-[0_18px_40px_-20px_rgba(0,0,0,0.7)] backdrop-blur-md">
                  <Lock className="h-3.5 w-3.5" />
                  Chat closed — read-only history
                </div>
              </div>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void send();
                }}
                className="fixed inset-x-0 z-30 bg-background/90 px-3 pt-2 backdrop-blur-md transition-[bottom] duration-300 ease-[var(--ease-spring)]"
                // Nav-less route: dock flush to the screen edge (keyboard lift
                // only) and pad for the home indicator INSIDE the bar, so no
                // message ever shows through a strip beneath the composer.
                style={{
                  bottom: "var(--kb-inset, 0px)",
                  paddingBottom: "max(env(safe-area-inset-bottom, 0px), 0.75rem)",
                }}
              >
                {/* Cinematic fade so chat content dissolves into composer */}
                <div
                  aria-hidden
                  className="pointer-events-none absolute inset-x-0 -top-8 h-8"
                  style={{
                    background:
                      "linear-gradient(to top, color-mix(in oklab, var(--background) 88%, transparent), transparent)",
                  }}
                />
                {/* Emerald hairline divider */}
                <div
                  aria-hidden
                  className="pointer-events-none absolute inset-x-6 -top-px h-px"
                  style={{
                    background:
                      "linear-gradient(90deg, transparent, color-mix(in oklab, var(--emerald-glow) 55%, transparent), transparent)",
                  }}
                />
                {replyTo && <ReplyPreviewStrip quote={replyTo} onCancel={() => setReplyTo(null)} />}
                <div className="relative flex items-center gap-2 rounded-2xl border border-white/10 bg-onyx/90 p-1.5 shadow-[0_22px_50px_-22px_rgba(0,0,0,0.85)] backdrop-blur-md">
                  <AttachmentMenu onPickImage={sendImage} onPickVideo={sendVideo} disabled={!meId} />
                  <input
                    value={text}
                    onChange={(e) => {
                      setText(e.target.value);
                      broadcastTyping();
                    }}
                    placeholder={isLive ? "Talk to the squad — they're live" : "Send a message…"}
                    maxLength={2000}
                    className="flex-1 bg-transparent px-2 py-2.5 text-sm text-pearl placeholder:text-mist focus:outline-none"
                  />
                  {text.trim() ? (
                    <motion.button
                      whileTap={{ scale: 0.92 }}
                      type="submit"
                      disabled={sending}
                      className="grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br from-[var(--emerald-core)] to-[var(--emerald-glow)] text-onyx glow-emerald-sm disabled:opacity-50"
                      aria-label="Send"
                    >
                      {sending ? (
                        <Loader2 className={cn("h-4 w-4", mounted && "animate-spin")} />
                      ) : (
                        <Send className="h-4 w-4" strokeWidth={2.6} />
                      )}
                    </motion.button>
                  ) : (
                    <RecorderButton onRecorded={sendVoice} disabled={!meId} />
                  )}
                </div>
              </form>
            )}
          </>
        )}
        {/* unused import suppression */}
        <span className="hidden">{REACTIONS.length}</span>
      </div>
    </>
  );
}

function formatCountdown(diffMs: number | null): string | null {
  if (diffMs == null) return null;
  if (diffMs <= 0) return null;
  const m = Math.floor(diffMs / 60000);
  if (m < 1) return "Starts now";
  if (m < 60) return `In ${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `In ${h}h`;
  const d = Math.floor(h / 24);
  return `In ${d}d`;
}

function UnreadHelpButton({ count }: { count: number }) {
  const [open, setOpen] = useState(false);
  const openerRef = useRef<HTMLButtonElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);

  // Focus management: move focus into the dialog on open, restore to the
  // opener on close. Trap Tab within the dialog, close on Escape.
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    // Defer so the dialog is in the DOM before we focus it.
    const t = window.setTimeout(() => closeRef.current?.focus(), 0);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setOpen(false);
        return;
      }
      if (e.key === "Tab" && dialogRef.current) {
        const focusables = dialogRef.current.querySelectorAll<HTMLElement>(
          'button, [href], [tabindex]:not([tabindex="-1"])',
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener("keydown", onKey);
      // Restore focus to opener (or saved element) after close.
      (openerRef.current ?? prev)?.focus?.();
    };
  }, [open]);

  return (
    <>
      <button
        ref={openerRef}
        type="button"
        onClick={() => setOpen(true)}
        aria-label="How is the unread count calculated?"
        aria-haspopup="dialog"
        aria-expanded={open}
        className="grid h-9 w-9 place-items-center rounded-full border border-white/10 bg-onyx/80 text-pearl shadow-2xl backdrop-blur-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--emerald-glow)]"
      >
        <HelpCircle className="h-4 w-4 text-[var(--emerald-glow)]" />
      </button>
      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="unread-help-title"
          aria-describedby="unread-help-desc"
          className="fixed inset-0 z-[var(--z-dialog,110)] flex items-end justify-center bg-onyx/70 backdrop-blur-sm sm:items-center"
          onClick={() => setOpen(false)}
        >
          <div
            ref={dialogRef}
            className="w-full max-w-md rounded-t-3xl border border-white/10 bg-card p-5 shadow-2xl sm:rounded-3xl focus:outline-none"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <h2 id="unread-help-title" className="font-display text-base font-bold text-pearl">
                About the unread count
              </h2>
              <button
                ref={closeRef}
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close help dialog"
                className="rounded-full border border-white/10 px-2 py-0.5 text-xs text-mist focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--emerald-glow)]"
              >
                Close
              </button>
            </div>
            <p id="unread-help-desc" className="mt-2 text-xs text-mist">
              You currently have <strong className="text-pearl">{count}</strong> unread message
              {count === 1 ? "" : "s"}.
            </p>
            <dl className="mt-3 space-y-3 text-xs text-mist">
              <div>
                <dt className="font-semibold text-pearl">What counts</dt>
                <dd>Messages sent by other members after the last time you opened this chat.</dd>
              </div>
              <div>
                <dt className="font-semibold text-pearl">What doesn't count</dt>
                <dd>
                  Your own messages and system notices (joins, pins, status changes) are excluded.
                </dd>
              </div>
              <div>
                <dt className="font-semibold text-pearl">When it clears</dt>
                <dd>
                  Scrolling to the bottom or tapping "Jump to latest" marks everything as read.
                </dd>
              </div>
              <div>
                <dt className="font-semibold text-pearl">Why the badge matches the list</dt>
                <dd>
                  The badge and the message list both read from the same "last read" timestamp, so
                  they stay in sync.
                </dd>
              </div>
            </dl>
            <div className="sticky bottom-0 z-10 -mx-5 -mb-5 mt-4 border-t border-white/10 bg-card/95 px-5 pt-3 pb-[calc(env(safe-area-inset-bottom,0px)+1rem)] backdrop-blur-md flex justify-end">
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="w-full rounded-full border border-border py-2 text-xs font-semibold text-mist hover:text-pearl transition"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
