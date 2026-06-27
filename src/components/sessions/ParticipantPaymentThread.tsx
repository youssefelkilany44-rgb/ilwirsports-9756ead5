/**
 * ParticipantPaymentThread — the player-side reader/replier for the
 * host↔participant payment thread (table: payment_messages).
 *
 * The host already has PaymentThreadSheet in the payments console; this is
 * the missing mirror: it surfaces "Message from host" on the player's own
 * session payment screen so messages the host sends are actually visible
 * and reply-able, with live updates via Supabase Realtime.
 *
 * Mounted from src/routes/sessions.$sessionId.tsx for non-host participants.
 */
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { MessageCircle, Send } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { createSafeChannel } from "@/integrations/supabase/safe-channel";
import {
  listPaymentMessages,
  sendPaymentMessage,
} from "@/lib/payments-flow.functions";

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
  const scrollerRef = useRef<HTMLDivElement | null>(null);

  const queryKey = ["payment-thread", sessionId, participantId] as const;
  const { data: msgs } = useQuery({
    queryKey,
    queryFn: () =>
      list({ data: { session_id: sessionId, participant_id: participantId } }),
    staleTime: 10_000,
  });

  // Realtime — participant's own payment thread.
  useEffect(() => {
    const cleanup = createSafeChannel(
      `payment-thread:${sessionId}:${participantId}`,
      (ch) =>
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

  // Auto-scroll to newest on update.
  useEffect(() => {
    const el = scrollerRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [msgs]);

  const messages = (msgs as any[]) ?? [];
  if (messages.length === 0) return null;

  async function submit() {
    const value = body.trim();
    if (!value) return;
    setBusy(true);
    try {
      await send({
        data: {
          session_id: sessionId,
          participant_id: participantId,
          body: value,
        },
      });
      setBody("");
      qc.invalidateQueries({ queryKey });
    } catch (e: any) {
      toast.error(e?.message ?? "Couldn't send");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      aria-label="Message from host"
      className="rounded-3xl border border-gold/25 bg-gradient-to-br from-gold/[0.06] via-black/30 to-black/40 p-4"
    >
      <header className="flex items-center gap-2 pb-3">
        <span className="grid h-7 w-7 place-items-center rounded-full bg-gold/15 text-gold">
          <MessageCircle className="h-3.5 w-3.5" />
        </span>
        <p className="text-[10px] font-bold uppercase tracking-[0.28em] text-gold">
          Message from host
        </p>
      </header>

      <div
        ref={scrollerRef}
        className="max-h-72 space-y-2 overflow-y-auto pr-1"
      >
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
              }`}
            >
              {m.body && <p className="whitespace-pre-wrap">{m.body}</p>}
              {m.media_url && (
                <a
                  href={m.media_url}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-2 block overflow-hidden rounded-xl border border-border"
                >
                  <img
                    src={m.media_url}
                    alt="Attachment"
                    className="max-h-56 w-full object-cover"
                  />
                </a>
              )}
              <p className="mt-1 text-[9px] font-bold uppercase tracking-[0.22em] text-mist">
                {mine ? "You" : "Host"} ·{" "}
                {new Date(m.created_at).toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </p>
            </div>
          );
        })}
      </div>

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
        <p className="mt-2 text-[10px] uppercase tracking-[0.22em] text-mist">
          Host unavailable
        </p>
      )}
    </section>
  );
}
