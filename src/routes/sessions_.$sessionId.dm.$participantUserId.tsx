import { createFileRoute, redirect, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Send, Loader2, Lock, CheckCheck, ChevronUp } from "lucide-react";
import { motion, useReducedMotion } from "framer-motion";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { safeSubscribe, safeRemoveChannel } from "@/integrations/supabase/safe-channel";
import { requireAuthClient } from "@/lib/require-auth-client";
import { cn } from "@/lib/utils";
import { TypingDots } from "@/components/chat/TypingDots";
import { PlayerAvatar } from "@/components/identity/PlayerAvatar";
import { MutualContextChip } from "@/components/identity/MutualContextChip";
import { useMutualContext } from "@/hooks/use-mutual-context";
import { BackButton } from "@/components/navigation/BackButton";
import { useUserId } from "@/hooks/use-user-id";
import { useVisibleChatRead } from "@/hooks/use-visible-chat-read";
import { latestReadCursor, isReadThrough } from "@/lib/chat-read-cursor";
import { useI18n } from "@/lib/i18n";
import { loadSessionDmPage, mergeSessionDmMessages, reconcileSessionDmPage, type SessionDmMessage as Msg, type SessionDmCursor } from "@/lib/session-dm-history";
import { usePrivateChatScroll } from "@/hooks/use-private-chat-scroll";

export const Route = createFileRoute("/sessions_/$sessionId/dm/$participantUserId")({
  beforeLoad: async () => requireAuthClient(),
  head: () => ({ meta: [{ title: "Direct Message — ILWIR" }] }),
  component: DmThreadRoute,
});

type Peer = { id: string; display_name: string | null; avatar_url: string | null };

function DmThreadRoute() {
  const actor = useUserId();
  const { sessionId, participantUserId } = Route.useParams();
  if (!actor) return <div className="grid min-h-dvh place-items-center"><Loader2 className="animate-spin" /></div>;
  return <DmThreadPage key={`${actor}:${sessionId}:${participantUserId}`} />;
}

function DmThreadPage() {
  const { t } = useI18n();
  const { sessionId, participantUserId } = Route.useParams();
  const [meId, setMeId] = useState<string | null>(null);
  const [hostId, setHostId] = useState<string | null>(null);
  const [sessionTitle, setSessionTitle] = useState<string>("Session");
  const [messages, setMessages] = useState<Msg[]>([]);
  const [olderCursor, setOlderCursor] = useState<SessionDmCursor | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [historyError, setHistoryError] = useState(false);
  const historyAbort = useRef(new AbortController());
  const historyPending = useRef(false);
  const historyEdits = useRef<Map<string, Msg> | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    historyAbort.current = controller;
    return () => controller.abort();
  }, []);
  const [peer, setPeer] = useState<Peer | null>(null);
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [mounted, setMounted] = useState(false);
  const [peerReadAt, setPeerReadAt] = useState<string | null>(null);
  const [initialReadAt, setInitialReadAt] = useState<string | null>(null);
  const [peerTypingUntil, setPeerTypingUntil] = useState(0);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const prefersReducedMotion = useReducedMotion();
  const dmChannelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const lastTypingSentRef = useRef(0);
  useEffect(() => {
    setMounted(true);
  }, []);

  // Tick to expire typing indicator
  useEffect(() => {
    const id = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const isHost = !!meId && !!hostId && meId === hostId;
  const isParticipant = !!meId && meId === participantUserId;
  const peerId = useMemo(() => {
    if (isHost) return participantUserId;
    if (isParticipant) return hostId;
    return null;
  }, [isHost, isParticipant, hostId, participantUserId]);

  // Bootstrap
  useEffect(() => {
    let active = true;
    (async () => {
      const { currentUserId } = await import("@/lib/current-user");
      const uid = await currentUserId();
      if (!active) return;
      setMeId(uid);

      const { data: s } = await supabase
        .from("sessions")
        .select("id, title, host_id")
        .eq("id", sessionId)
        .maybeSingle();
      if (!active) return;
      if (!s) {
        setAllowed(false);
        setLoading(false);
        return;
      }
      setHostId(s.host_id);
      setSessionTitle(s.title ?? "Session");

      const allow = uid === s.host_id || uid === participantUserId;
      setAllowed(allow);
      if (!allow) {
        setLoading(false);
        return;
      }

      // Peer profile
      const otherId = uid === s.host_id ? participantUserId : s.host_id;
      const { data: prof } = await supabase
        .from("profiles")
        .select("id, display_name, avatar_url")
        .eq("id", otherId)
        .maybeSingle();
      if (active && prof) setPeer(prof as Peer);

      // Latest messages first; older history remains reachable via a stable cursor.
      const edits = new Map<string, Msg>();
      historyEdits.current = edits;
      try {
        const page = await loadSessionDmPage(uid!, sessionId, participantUserId, null, historyAbort.current.signal);
        if (active) { setMessages((current) => mergeSessionDmMessages(current, reconcileSessionDmPage(page.messages, edits))); setOlderCursor(page.before); }
      } catch {
        if (active) setHistoryError(true);
      } finally {
        if (historyEdits.current === edits) historyEdits.current = null;
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [sessionId, participantUserId]);

  // Realtime
  useEffect(() => {
    if (!allowed || !meId) return;
    const ch = supabase
      .channel(`dm:${sessionId}:${participantUserId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "session_dm_messages",
          filter: `session_id=eq.${sessionId}`,
        },
        (payload) => {
          const row = payload.new as Msg & { participant_user_id: string };
          if (row.participant_user_id !== participantUserId) return;
          if (row.sender_id === meId) onOwnMessage();
          setMessages((prev) => mergeSessionDmMessages(prev, [row]));
          // Sender stopped typing as soon as a message lands.
          if (row.sender_id !== meId) setPeerTypingUntil(0);
        },
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "session_dm_messages",
          filter: `session_id=eq.${sessionId}`,
        },
        (payload) => {
          const row = payload.new as Msg & { participant_user_id: string };
          if (row.participant_user_id !== participantUserId) return;
          historyEdits.current?.set(row.id, row);
          setMessages((prev) => prev.map((m) => (m.id === row.id ? { ...m, ...row } : m)));
        },
      )
      .on("broadcast", { event: "typing" }, (payload) => {
        const { user_id } = (payload.payload ?? {}) as { user_id?: string };
        if (!user_id || user_id === meId) return;
        setPeerTypingUntil(Date.now() + 3500);
      });
    safeSubscribe(ch);
    dmChannelRef.current = ch;
    return () => {
      dmChannelRef.current = null;
      safeRemoveChannel(ch);
    };
  }, [sessionId, participantUserId, allowed, meId]);

  const { register: registerSeen, retry: retryVisibleRead } = useVisibleChatRead(
    allowed && !loading && initialReadAt !== null && peerId ? `session-dm:${sessionId}:${peerId}` : null,
    meId,
    async (at) => {
      if (!meId || !peerId) return;
      const { error } = await supabase.from("session_dm_reads").upsert(
        { session_id: sessionId, reader_user_id: meId, peer_user_id: peerId, last_read_at: at },
        { onConflict: "session_id,reader_user_id,peer_user_id" },
      );
      if (error) throw new Error("Read acknowledgement unavailable");
    },
  );

  // Read the divider's prior cursor once; observing messages owns acknowledgements.
  const retryVisibleReadRef = useRef(retryVisibleRead);
  retryVisibleReadRef.current = retryVisibleRead;
  useEffect(() => {
    if (!allowed || !meId || !peerId) return;
    let cancelled = false;
    let priorLoaded = false;
    let priorPending = false;
    const loadPrior = async () => {
      if (cancelled || priorLoaded || priorPending) return;
      priorPending = true;
      try {
        const { data, error } = await supabase.from("session_dm_reads").select("last_read_at")
          .eq("session_id", sessionId).eq("reader_user_id", meId).eq("peer_user_id", peerId).maybeSingle();
        if (!cancelled && !error) { priorLoaded = true; setInitialReadAt(data?.last_read_at ?? ""); }
      } finally { priorPending = false; }
    };
    const retryPrior = () => { void loadPrior().catch(() => {}); };
    retryPrior();
    window.addEventListener("online", retryPrior);
    window.addEventListener("focus", retryPrior);

    // Initial peer read marker
    void supabase
      .from("session_dm_reads")
      .select("last_read_at")
      .eq("session_id", sessionId)
      .eq("reader_user_id", peerId)
      .eq("peer_user_id", meId)
      .maybeSingle()
      .then(({ data }) => {
        if (!cancelled && data?.last_read_at) setPeerReadAt((prev) => latestReadCursor(prev, data.last_read_at));
      });

    const ch = supabase.channel(`dm-reads:${sessionId}:${meId}:${peerId}`).on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "session_dm_reads",
        filter: `session_id=eq.${sessionId}`,
      },
      (payload: any) => {
        const row = (payload.new ?? payload.old) as {
          reader_user_id: string;
          peer_user_id: string;
          last_read_at: string;
        };
        if (!cancelled && row.reader_user_id === peerId && row.peer_user_id === meId) {
          setPeerReadAt((prev) => latestReadCursor(prev, row.last_read_at));
        }
      },
    );
    safeSubscribe(ch, (status) => { if (!cancelled && status === "SUBSCRIBED") { retryPrior(); retryVisibleReadRef.current(); } });

    return () => {
      cancelled = true;
      window.removeEventListener("online", retryPrior);
      window.removeEventListener("focus", retryPrior);
      safeRemoveChannel(ch);
    };
  }, [sessionId, allowed, meId, peerId]);

  // Compute first unread message (from peer, after my prior last_read_at).
  const firstUnreadIdx = useMemo(() => {
    if (initialReadAt === null || !meId) return -1;
    for (let i = 0; i < messages.length; i++) {
      const m = messages[i];
      if (m.sender_id === meId) continue;
      if (!isReadThrough(initialReadAt, m.created_at)) return i;
    }
    return -1;
  }, [messages, initialReadAt, meId]);

  const { scrollRef, firstUnreadAnchorRef, onScroll, beginHistoryNavigation, preparePrepend, onOwnMessage } =
    usePrivateChatScroll(messages, initialReadAt, firstUnreadIdx);

  async function loadHistory(older: boolean) {
    if (!meId || !allowed || historyPending.current || (older && !olderCursor)) return;
    if (older) beginHistoryNavigation();
    historyPending.current = true;
    const edits = new Map<string, Msg>();
    historyEdits.current = edits;
    setLoadingOlder(true);
    try {
      const page = await loadSessionDmPage(meId, sessionId, participantUserId, older ? olderCursor : null, historyAbort.current.signal);
      if (historyAbort.current.signal.aborted) return;
      if (older) preparePrepend();
      setMessages((current) => mergeSessionDmMessages(current, reconcileSessionDmPage(page.messages, edits)));
      setOlderCursor(page.before);
      setHistoryError(false);
    } catch {
      if (!historyAbort.current.signal.aborted) setHistoryError(true);
    } finally {
      if (historyEdits.current === edits) historyEdits.current = null;
      historyPending.current = false;
      if (!historyAbort.current.signal.aborted) setLoadingOlder(false);
    }
  }

  async function send() {
    const body = text.trim();
    if (!body || sending || !meId) return;
    setSending(true);
    const { error } = await supabase.from("session_dm_messages").insert({
      session_id: sessionId,
      participant_user_id: participantUserId,
      sender_id: meId,
      body,
    });
    setSending(false);
    if (error) {
      toast.error("Could not send", { description: error.message });
      return;
    }
    setText("");
  }

  if (loading || allowed === null) {
    return (
      <div className="min-h-dvh flex items-center justify-center bg-background text-muted-foreground">
        <Loader2 className="h-5 w-5 animate-spin" />
      </div>
    );
  }

  if (!allowed) {
    return (
      <div className="min-h-dvh flex flex-col items-center justify-center gap-3 bg-background px-6 text-center">
        <Lock className="h-8 w-8 text-muted-foreground" />
        <div className="text-base font-semibold text-foreground">This thread is private</div>
        <div className="text-sm text-muted-foreground">
          Direct messages are visible only to the session host and that player.
        </div>
        <Link
          to="/sessions/$sessionId"
          params={{ sessionId }}
          className="mt-2 inline-flex items-center gap-1.5 text-sm text-primary"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to session
        </Link>
      </div>
    );
  }

  return (
    <div className="flex h-dvh min-h-0 flex-col overflow-hidden bg-background">
      {/* Header */}
      <header className="sticky top-0 z-20 flex shrink-0 items-center gap-3 border-b border-border/60 bg-background/95 px-4 py-3 backdrop-blur-md">
        <BackButton fallbackTo={`/sessions/${sessionId}`} />
        <div className="flex min-w-0 items-center gap-3">
          <PlayerAvatar
            userId={peer?.id}
            avatarUrl={peer?.avatar_url ?? null}
            displayName={peer?.display_name ?? null}
            size={36}
          />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-sm font-semibold text-foreground">
                {peer?.display_name ?? "Player"}
              </span>
              <PeerMutualChip peerId={peer?.id ?? null} />
            </div>
            <div className="truncate text-[11px] text-muted-foreground">
              {isHost ? "Host → Player DM" : "Private message with host"} · {sessionTitle}
            </div>
          </div>
        </div>
      </header>

      {/* Messages */}
      <div
        ref={scrollRef}
        className="min-h-0 flex-1 overflow-y-auto px-4 py-4"
        onScroll={onScroll}
        style={{ scrollbarGutter: "stable" }}
      >
        {historyError && (
          <div role="status" className="mb-3 flex items-center justify-between gap-3 text-sm text-muted-foreground">
            <span>{t("chats.error.description")}</span>
            <button type="button" disabled={loadingOlder} className="shrink-0 underline" onClick={() => void loadHistory(!!olderCursor)}>{t("common.retry")}</button>
          </div>
        )}
        {olderCursor && (
          <button type="button" disabled={loadingOlder} onClick={() => void loadHistory(true)}
            className="mx-auto mb-3 flex min-h-11 items-center gap-2 text-sm text-muted-foreground">
            {loadingOlder ? <Loader2 className="h-4 w-4 animate-spin" /> : <ChevronUp className="h-4 w-4" />}
            {t("chats.loadOlder")}
          </button>
        )}
        {messages.length === 0 && !historyError ? (
          <div className="mx-auto mt-12 max-w-xs text-center text-sm text-muted-foreground">
            {isHost
              ? "Start a private conversation with this player."
              : "Send the host a private message. Only the two of you can see this thread."}
          </div>
        ) : (
          (() => {
            // Last own message id that the peer has read.
            let lastSeenMineId: string | null = null;
            if (peerReadAt) {
              for (let i = messages.length - 1; i >= 0; i--) {
                const mm = messages[i];
                if (mm.sender_id !== meId) continue;
                if (isReadThrough(peerReadAt, mm.created_at)) {
                  lastSeenMineId = mm.id;
                  break;
                }
              }
            }
            return (
              <ul className="space-y-1.5">
                {messages.map((m, idx) => {
                  const mine = m.sender_id === meId;
                  const hidden = !!m.hidden_at;
                  const prev = messages[idx - 1];
                  const next = messages[idx + 1];
                  const showDay = !prev || !isSameDay(prev.created_at, m.created_at);
                  const showTime =
                    !next ||
                    next.sender_id !== m.sender_id ||
                    minutesBetween(m.created_at, next.created_at) >= 5;
                  const showSeen = mine && m.id === lastSeenMineId;
                  return (
                    <div key={m.id}>
                      {showDay && (
                        <div className="my-3 flex items-center justify-center">
                          <span className="rounded-full bg-muted px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                            {formatDayLabel(m.created_at)}
                          </span>
                        </div>
                      )}
                      {idx === firstUnreadIdx && (
                        <div ref={firstUnreadAnchorRef} className="my-3 flex items-center gap-2">
                          <span className="h-px flex-1 bg-emerald-glow/30" />
                          <span className="rounded-full bg-emerald-core/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.18em] text-emerald-glow ring-1 ring-emerald-glow/30">
                            New messages
                          </span>
                          <span className="h-px flex-1 bg-emerald-glow/30" />
                        </div>
                      )}
                      <li data-message-id={m.id} ref={(element) => registerSeen(element, { ...m, eligible: !hidden && m.sender_id === peerId })} className={cn("flex flex-col", mine ? "items-end" : "items-start")}>
                        <div
                          className={cn(
                            "max-w-[80%] rounded-2xl px-3.5 py-2 text-sm leading-relaxed",
                            mine
                              ? "bg-gradient-emerald text-primary-foreground"
                              : "border border-border bg-card text-pearl",
                            hidden && "italic opacity-60",
                          )}
                        >
                          {hidden ? "Message hidden" : m.body}
                        </div>
                        {showTime && (
                          <span className="mt-0.5 px-1 text-[10px] text-muted-foreground">
                            {formatTime(m.created_at)}
                            {showSeen && (
                              <motion.span
                                initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.7 }}
                                animate={{ opacity: 1, scale: 1 }}
                                transition={{ duration: 0.25, ease: "easeOut" }}
                                className="ml-1.5 inline-flex items-center gap-0.5 font-semibold text-emerald-glow"
                              >
                                · <CheckCheck className="h-3 w-3" aria-hidden="true" /> Seen
                              </motion.span>
                            )}
                          </span>
                        )}
                        {!showTime && showSeen && (
                          <motion.span
                            initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.7 }}
                            animate={{ opacity: 1, scale: 1 }}
                            transition={{ duration: 0.25, ease: "easeOut" }}
                            className="mt-0.5 inline-flex items-center gap-0.5 px-1 text-[10px] font-semibold text-emerald-glow"
                          >
                            <CheckCheck className="h-3 w-3" aria-hidden="true" /> Seen
                          </motion.span>
                        )}
                      </li>
                    </div>
                  );
                })}
              </ul>
            );
          })()
        )}
        {peerTypingUntil > nowTick && <TypingDots names={[peer?.display_name ?? "Player"]} />}
      </div>

      {/* Composer */}
      <div
        className="sticky bottom-0 z-20 shrink-0 border-t border-border/60 bg-background/95 px-3 pt-2 backdrop-blur-md transition-[padding] duration-300 ease-[var(--ease-spring)]"
        style={{
          paddingBottom: "calc(env(safe-area-inset-bottom) + var(--kb-inset, 0px) + 0.5rem)",
        }}
      >
        <div className="flex items-end gap-2">
          <textarea
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              if (!meId || !dmChannelRef.current) return;
              const now = Date.now();
              if (now - lastTypingSentRef.current < 1500) return;
              lastTypingSentRef.current = now;
              void dmChannelRef.current.send({
                type: "broadcast",
                event: "typing",
                payload: { user_id: meId },
              });
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send();
              }
            }}
            rows={1}
            placeholder={isHost ? "Message player…" : "Message host…"}
            className="max-h-32 min-h-[40px] flex-1 resize-none rounded-2xl border border-border bg-background px-3.5 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
          />
          <button
            type="button"
            onClick={send}
            disabled={!text.trim() || sending}
            className={cn(
              "inline-flex h-10 w-10 items-center justify-center rounded-full transition active:scale-95",
              text.trim() && !sending
                ? "bg-primary text-primary-foreground"
                : "bg-muted text-muted-foreground",
            )}
            aria-label="Send"
          >
            {sending ? (
              <Loader2 className={cn("h-4 w-4", mounted && "animate-spin")} />
            ) : (
              <Send className="h-4 w-4" />
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

function isSameDay(a: string, b: string): boolean {
  const da = new Date(a);
  const db = new Date(b);
  return (
    da.getFullYear() === db.getFullYear() &&
    da.getMonth() === db.getMonth() &&
    da.getDate() === db.getDate()
  );
}

function minutesBetween(a: string, b: string): number {
  return Math.abs(new Date(b).getTime() - new Date(a).getTime()) / 60000;
}

function formatDayLabel(iso: string): string {
  const d = new Date(iso);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (isSameDay(iso, today.toISOString())) return "Today";
  if (isSameDay(iso, yesterday.toISOString())) return "Yesterday";
  const sameYear = d.getFullYear() === today.getFullYear();
  return d.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: sameYear ? undefined : "numeric",
  });
}

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

function PeerMutualChip({ peerId }: { peerId: string | null }) {
  const { data } = useMutualContext(peerId ? [peerId] : []);
  const ctx = peerId ? data?.[peerId] : undefined;
  return <MutualContextChip ctx={ctx} />;
}
