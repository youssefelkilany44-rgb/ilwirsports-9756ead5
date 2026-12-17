/**
 * ParticipantPaymentThread — player-side reader/replier for the
 * host↔participant payment thread (table: payment_messages).
 *
 * Adds:
 *  - Unread badge (incoming messages newer than the local last-seen stamp).
 *  - Optimistic reply (instant local echo, rollback + clear error on failure).
 *  - Live updates via Supabase Realtime.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { MessageCircle, Send, AlertTriangle, RotateCw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { createSafeChannel } from "@/integrations/supabase/safe-channel";
import { listPaymentMessages, sendPaymentMessage } from "@/lib/payments-flow.functions";
import { showServerFnErrorToast } from "@/lib/serverfn-error-toast";
import { track } from "@/lib/analytics";

type Msg = {
  id: string;
  sender_id: string;
  body: string | null;
  media_url: string | null;
  kind: string | null;
  created_at: string;
  _optimistic?: boolean;
  _failed?: boolean;
};

type FailedDraft = {
  id: string;
  body: string;
  attempts: number;
  lastError: string;
};

export function ParticipantPaymentThread({
  sessionId,
  participantId,
  hostId,
}: {
  sessionId: string;
  participantId: string;
  hostId: string | null;
}) {
  const list = useServerFn(listPaymentMessages);
  const send = useServerFn(sendPaymentMessage);
  const qc = useQueryClient();
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [optimistic, setOptimistic] = useState<Msg[]>([]);
  const [failed, setFailed] = useState<FailedDraft[]>([]);
  const reopenedRef = useRef(false);
  const scrollerRef = useRef<HTMLDivElement | null>(null);

  const seenKey = `ilwir.payment-thread.seen:${sessionId}:${participantId}`;
  const [lastSeen, setLastSeen] = useState<string>(() => {
    if (typeof window === "undefined") return "1970-01-01T00:00:00Z";
    return window.localStorage.getItem(seenKey) ?? "1970-01-01T00:00:00Z";
  });

  const queryKey = ["payment-thread", sessionId, participantId] as const;
  const { data: msgs } = useQuery({
    queryKey,
    queryFn: () => list({ data: { session_id: sessionId, participant_id: participantId } }),
    staleTime: 10_000,
  });

  useEffect(() => {
    const cleanup = createSafeChannel(`payment-thread:${sessionId}:${participantId}`, (ch) =>
      ch.on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "payment_messages",
          filter: `participant_id=eq.${participantId}`,
        },
        (p: any) => {
          if (p?.new?.session_id === sessionId || p?.old?.session_id === sessionId) {
            qc.invalidateQueries({ queryKey });
          }
        },
      ),
    );
    return () => cleanup();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId, participantId]);

  const serverMessages = (msgs as Msg[] | undefined) ?? [];
  // Merge optimistic; drop optimistic items whose body now matches a server row.
  const messages = useMemo<Msg[]>(() => {
    const serverBodies = new Set(
      serverMessages
        .filter((m) => m.sender_id === participantId)
        .map((m) => `${m.body ?? ""}|${m.media_url ?? ""}`),
    );
    const pending = optimistic.filter(
      (m) => !serverBodies.has(`${m.body ?? ""}|${m.media_url ?? ""}`),
    );
    return [...serverMessages, ...pending];
  }, [serverMessages, optimistic, participantId]);

  // Auto-scroll on update.
  useEffect(() => {
    const el = scrollerRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length]);

  const unread = useMemo(
    () =>
      serverMessages.filter((m) => m.sender_id !== participantId && m.created_at > lastSeen).length,
    [serverMessages, participantId, lastSeen],
  );

  function markSeen(via: "focus" | "click" | "reopen" = "focus") {
    if (unread <= 0 && via !== "reopen") return;
    const cleared = unread;
    const stamp = new Date().toISOString();
    setLastSeen(stamp);
    try {
      window.localStorage.setItem(seenKey, stamp);
    } catch {
      /* ignore quota */
    }
    if (cleared > 0) {
      track("payment_thread_unread_cleared", {
        session_id: sessionId,
        participant_id: participantId,
        count: cleared,
        via,
      });
    }
  }

  // Fire a "reopen" clear once when the thread first mounts with unread > 0.
  useEffect(() => {
    if (reopenedRef.current) return;
    if (unread > 0) {
      reopenedRef.current = true;
      // Defer so the badge briefly renders for the user before clearing.
      const t = setTimeout(() => markSeen("reopen"), 1200);
      return () => clearTimeout(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unread]);

  if (messages.length === 0 && failed.length === 0) return null;

  async function attemptSend(value: string, draftId: string, attempt: number) {
    try {
      await send({
        data: {
          session_id: sessionId,
          participant_id: participantId,
          body: value,
        },
      });
      qc.invalidateQueries({ queryKey });
      setFailed((p) => p.filter((d) => d.id !== draftId));
      setOptimistic((p) => p.filter((m) => m.id !== draftId));
      if (attempt > 1) toast.success("Reply sent");
    } catch (e: any) {
      const msg = e?.message ?? "Couldn't send reply";
      setOptimistic((p) => p.map((m) => (m.id === draftId ? { ...m, _failed: true } : m)));
      setFailed((p) => {
        const others = p.filter((d) => d.id !== draftId);
        return [...others, { id: draftId, body: value, attempts: attempt, lastError: msg }];
      });
      showServerFnErrorToast({
        title: attempt > 1 ? "Retry failed" : "Reply not sent",
        error: `${msg} — tap retry to try again.`,
        onRetry: () => {
          track("payment_reply_retry", {
            session_id: sessionId,
            participant_id: participantId,
            attempt: attempt + 1,
          });
          void attemptSend(value, draftId, attempt + 1);
        },
      });
    }
  }

  async function submit() {
    const value = body.trim();
    if (!value || busy) return;
    const tempId = `tmp-${Date.now()}`;
    const echo: Msg = {
      id: tempId,
      sender_id: participantId,
      body: value,
      media_url: null,
      kind: "text",
      created_at: new Date().toISOString(),
      _optimistic: true,
    };
    setOptimistic((p) => [...p, echo]);
    setBody("");
    setBusy(true);
    try {
      await attemptSend(value, tempId, 1);
    } finally {
      setBusy(false);
    }
  }

  function retryDraft(draft: FailedDraft) {
    setOptimistic((p) => p.map((m) => (m.id === draft.id ? { ...m, _failed: false } : m)));
    track("payment_reply_retry", {
      session_id: sessionId,
      participant_id: participantId,
      attempt: draft.attempts + 1,
    });
    void attemptSend(draft.body, draft.id, draft.attempts + 1);
  }

  function discardDraft(draft: FailedDraft) {
    setFailed((p) => p.filter((d) => d.id !== draft.id));
    setOptimistic((p) => p.filter((m) => m.id !== draft.id));
  }

  return (
    <section
      aria-label="Message from host"
      onFocus={() => markSeen("focus")}
      onClick={() => unread > 0 && markSeen("click")}
      className="rounded-3xl border border-gold/25 bg-gradient-to-br from-gold/[0.06] via-black/30 to-black/40 p-4"
    >
      <header className="flex items-center gap-2 pb-3">
        <span className="grid h-7 w-7 place-items-center rounded-full bg-gold/15 text-gold">
          <MessageCircle className="h-3.5 w-3.5" />
        </span>
        <p className="text-[10px] font-bold uppercase tracking-[0.28em] text-gold">
          Message from host
        </p>
        {unread > 0 && (
          <span
            role="status"
            aria-label={`${unread} new message${unread === 1 ? "" : "s"} from host`}
            className="ml-auto inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-gold px-1.5 text-[10px] font-bold text-onyx"
          >
            {unread}
          </span>
        )}
      </header>

      <div ref={scrollerRef} className="max-h-72 space-y-2 overflow-y-auto pr-1">
        {messages.map((m) => {
          const mine = m.sender_id === participantId;
          const isSystem = m.kind === "system";
          return (
            <div
              key={m.id}
              className={`rounded-2xl border px-3 py-2 text-[13px] leading-snug ${
                isSystem
                  ? "border-border bg-background/50 text-mist"
                  : mine
                    ? "ml-6 border-emerald-glow/30 bg-emerald-glow/10 text-pearl"
                    : "mr-6 border-gold/30 bg-gold/[0.07] text-pearl"
              } ${m._optimistic ? "opacity-60" : ""}`}
            >
              {m.body && <p className="whitespace-pre-wrap">{m.body}</p>}
              {m.media_url && (
                <FreshMediaLink storedUrl={m.media_url} />
              )}
              <p className="mt-1 text-[9px] font-bold uppercase tracking-[0.22em] text-mist">
                {mine ? (m._optimistic ? "Sending…" : "You") : "Host"} ·{" "}
                {new Date(m.created_at).toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                  hour12: true,
                })}
              </p>
            </div>
          );
        })}
      </div>

      {failed.length > 0 && (
        <ul role="list" aria-label="Replies that failed to send" className="mt-3 space-y-2">
          {failed.map((d) => (
            <li
              key={d.id}
              className="rounded-2xl border border-red-500/40 bg-red-500/10 p-3 text-[12px] text-pearl"
            >
              <div className="flex items-start gap-2">
                <AlertTriangle
                  aria-hidden="true"
                  className="mt-0.5 h-4 w-4 flex-shrink-0 text-red-300"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-red-200">
                    Reply not sent · attempt {d.attempts}
                  </p>
                  <p className="mt-1 truncate">{d.body}</p>
                  <p className="mt-1 text-[11px] text-red-200/80">{d.lastError}</p>
                </div>
              </div>
              <div className="mt-2 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => retryDraft(d)}
                  className="inline-flex items-center gap-1 rounded-full border border-gold/40 bg-gold/10 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.18em] text-gold hover:bg-gold/20"
                >
                  <RotateCw aria-hidden="true" className="h-3 w-3" />
                  Retry
                </button>
                <button
                  type="button"
                  onClick={() => discardDraft(d)}
                  className="rounded-full border border-border px-3 py-1 text-[11px] font-bold uppercase tracking-[0.18em] text-mist hover:text-pearl"
                >
                  Discard
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
        className="mt-3 flex items-center gap-2"
      >
        <label htmlFor="participant-payment-reply" className="sr-only">
          Reply to host
        </label>
        <input
          id="participant-payment-reply"
          type="text"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          onFocus={() => markSeen("focus")}
          placeholder="Reply to host…"
          className="min-w-0 flex-1 rounded-full border border-border bg-background px-4 py-2 text-[13px] text-pearl placeholder:text-mist focus:outline-none focus:ring-2 focus:ring-gold/40"
          disabled={busy}
        />
        <button
          type="submit"
          aria-label="Send reply"
          disabled={busy || !body.trim()}
          className="grid h-10 w-10 place-items-center rounded-full bg-gradient-to-br from-gold to-amber-400 text-onyx disabled:opacity-40"
        >
          <Send className="h-4 w-4" />
        </button>
      </form>
      {!hostId && (
        <p className="mt-2 text-[10px] uppercase tracking-[0.22em] text-mist">Host unavailable</p>
      )}
    </section>
  );
}

// Reference to satisfy the linter — supabase import retained for future
// realtime hookups beyond the channel above.
void supabase;

/** Extract the chat-media object path from a stored signed URL, if any. */
function chatMediaPath(url: string): string | null {
  const m = url.match(/\/object\/sign\/chat-media\/([^?]+)/);
  return m ? decodeURIComponent(m[1]) : null;
}

/**
 * Re-signs payment-thread images at view time with a short lifetime, so
 * storage RLS is re-checked and removed participants lose access.
 */
function FreshMediaLink({ storedUrl }: { storedUrl: string }) {
  const path = chatMediaPath(storedUrl);
  const { data: url } = useQuery({
    queryKey: ["chat-media-signed", path ?? storedUrl],
    enabled: !!path,
    staleTime: 8 * 60 * 1000,
    refetchInterval: 8 * 60 * 1000,
    queryFn: async () => {
      const { data, error } = await supabase.storage
        .from("chat-media")
        .createSignedUrl(path!, 10 * 60);
      if (error) throw error;
      return data.signedUrl;
    },
  });
  const href = path ? url : storedUrl;
  if (!href) return null;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="mt-2 block overflow-hidden rounded-xl border border-border"
    >
      <img src={href} alt="Attachment" className="max-h-56 w-full object-cover" />
    </a>
  );
}
