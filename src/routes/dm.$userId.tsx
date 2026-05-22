import { createFileRoute, redirect, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Send, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { PlayerAvatar } from "@/components/identity/PlayerAvatar";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/dm/$userId")({
  beforeLoad: async () => {
    if (typeof window === "undefined") return;
    const { data } = await supabase.auth.getSession();
    if (!data.session) throw redirect({ to: "/login" });
  },
  head: () => ({ meta: [{ title: "Direct Message — ILWIR" }] }),
  component: DmPage,
});

type Profile = { id: string; display_name: string | null; avatar_url: string | null; username: string | null };
type Msg = {
  id: string;
  thread_id: string;
  sender_id: string;
  body: string | null;
  media_url: string | null;
  kind: string;
  created_at: string;
  deleted_at: string | null;
  pending?: boolean;
  failed?: boolean;
};

function DmPage() {
  const { userId: otherId } = Route.useParams();
  const [meId, setMeId] = useState<string | null>(null);
  const [threadId, setThreadId] = useState<string | null>(null);
  const [other, setOther] = useState<Profile | null>(null);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      const { data: u } = await supabase.auth.getUser();
      if (!active) return;
      const uid = u.user?.id ?? null;
      setMeId(uid);
      if (!uid) {
        setError("Please sign in");
        setLoading(false);
        return;
      }
      if (uid === otherId) {
        setError("You can't message yourself");
        setLoading(false);
        return;
      }

      // Load other profile
      const { data: prof } = await supabase
        .from("profiles")
        .select("id, display_name, avatar_url, username")
        .eq("id", otherId)
        .maybeSingle();
      if (!active) return;
      if (!prof) {
        setError("Player not found");
        setLoading(false);
        return;
      }
      setOther(prof as Profile);

      // Get or create thread
      const { data: tid, error: rpcErr } = await supabase.rpc(
        "get_or_create_dm_thread",
        { other_user: otherId },
      );
      if (!active) return;
      if (rpcErr || !tid) {
        setError(rpcErr?.message ?? "Couldn't open conversation");
        setLoading(false);
        return;
      }
      const tIdStr = tid as unknown as string;
      setThreadId(tIdStr);

      // Initial messages
      const { data: msgs } = await supabase
        .from("dm_messages")
        .select("id, thread_id, sender_id, body, media_url, kind, created_at, deleted_at")
        .eq("thread_id", tIdStr)
        .order("created_at", { ascending: true })
        .limit(200);
      if (active) setMessages((msgs ?? []) as Msg[]);

      // Mark read
      void supabase.from("dm_reads").upsert(
        { thread_id: tIdStr, user_id: uid, last_read_at: new Date().toISOString() },
        { onConflict: "thread_id,user_id" },
      );

      setLoading(false);

      // Realtime
      const ch = supabase.channel(`dm-${tIdStr}`);
      ch.on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "dm_messages",
          filter: `thread_id=eq.${tIdStr}`,
        },
        (payload) => {
          const m = payload.new as Msg;
          setMessages((prev) => {
            if (prev.some((x) => x.id === m.id)) return prev;
            if (uid && m.sender_id === uid) {
              const idx = prev.findIndex(
                (x) =>
                  x.pending &&
                  x.sender_id === uid &&
                  (x.body ?? "") === (m.body ?? ""),
              );
              if (idx >= 0) {
                const next = prev.slice();
                next[idx] = { ...m, pending: false };
                return next;
              }
            }
            return [...prev, m];
          });
          if (m.sender_id !== uid) {
            void supabase.from("dm_reads").upsert(
              { thread_id: tIdStr, user_id: uid, last_read_at: new Date().toISOString() },
              { onConflict: "thread_id,user_id" },
            );
          }
        },
      );
      void ch.subscribe();
      channelRef.current = ch;
    })();
    return () => {
      active = false;
      if (channelRef.current) supabase.removeChannel(channelRef.current);
      channelRef.current = null;
    };
  }, [otherId]);

  // Auto-scroll to bottom
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [messages.length]);

  async function send() {
    const body = text.trim();
    if (!body || !meId || !threadId || sending) return;
    setSending(true);
    const tempId = `temp-${crypto.randomUUID()}`;
    const optimistic: Msg = {
      id: tempId,
      thread_id: threadId,
      sender_id: meId,
      body,
      media_url: null,
      kind: "text",
      created_at: new Date().toISOString(),
      deleted_at: null,
      pending: true,
    };
    setMessages((prev) => [...prev, optimistic]);
    setText("");
    const { error: insErr } = await supabase
      .from("dm_messages")
      .insert({ thread_id: threadId, sender_id: meId, body, kind: "text" });
    setSending(false);
    if (insErr) {
      setMessages((prev) =>
        prev.map((m) => (m.id === tempId ? { ...m, failed: true, pending: false } : m)),
      );
      toast.error(insErr.message);
      return;
    }
    // Safety reconcile: if realtime hasn't replaced the pending row, fetch it.
    setTimeout(async () => {
      let stillPending = false;
      setMessages((prev) => {
        stillPending = prev.some((m) => m.id === tempId && m.pending);
        return prev;
      });
      if (!stillPending) return;
      const { data: row } = await supabase
        .from("dm_messages")
        .select("id, thread_id, sender_id, body, media_url, kind, created_at, deleted_at")
        .eq("thread_id", threadId)
        .eq("sender_id", meId)
        .eq("body", body)
        .gte("created_at", optimistic.created_at)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (!row) return;
      setMessages((prev) => {
        if (prev.some((x) => x.id === row.id)) {
          return prev.filter((m) => m.id !== tempId);
        }
        return prev.map((m) =>
          m.id === tempId ? { ...(row as Msg), pending: false } : m,
        );
      });
    }, 4000);
  }

  const otherName = other?.display_name ?? "Player";

  return (
    <div className="fixed inset-0 flex flex-col bg-onyx text-pearl">
      {/* Header */}
      <header className="flex items-center gap-3 border-b border-gold/15 bg-onyx/95 px-3 py-2.5 pt-[max(env(safe-area-inset-top),0.5rem)]">
        <Link
          to="/sessions"
          className="-ml-1 inline-flex h-9 w-9 items-center justify-center rounded-full text-mist hover:text-pearl"
          aria-label="Back"
        >
          <ArrowLeft className="h-5 w-5" />
        </Link>
        {other && (
          <Link
            to="/u/$handle"
            params={{ handle: other.username ?? other.id.slice(0, 8) }}
            className="flex flex-1 items-center gap-3 truncate"
          >
            <PlayerAvatar
              userId={other.id}
              avatarUrl={other.avatar_url}
              displayName={otherName}
              size={36}
            />
            <div className="min-w-0">
              <p className="truncate font-display text-sm font-bold text-pearl">
                {otherName}
              </p>
              <p className="truncate text-[11px] text-mist">Direct message</p>
            </div>
          </Link>
        )}
      </header>

      {/* Body */}
      {loading ? (
        <div className="flex flex-1 items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-mist" />
        </div>
      ) : error ? (
        <div className="flex flex-1 items-center justify-center px-6 text-center text-sm text-mist">
          {error}
        </div>
      ) : (
        <>
          <div
            ref={scrollRef}
            className="flex-1 space-y-2 overflow-y-auto px-3 py-4"
          >
            {messages.length === 0 && (
              <p className="mt-8 text-center text-[12px] text-mist">
                Say salaam — this is the start of your conversation with {otherName}.
              </p>
            )}
            {messages.map((m) => {
              const mine = m.sender_id === meId;
              return (
                <div
                  key={m.id}
                  className={cn(
                    "flex",
                    mine ? "justify-end" : "justify-start",
                  )}
                >
                  <div
                    className={cn(
                      "max-w-[78%] rounded-2xl px-3.5 py-2 text-[14px] leading-relaxed shadow-sm",
                      mine
                        ? "rounded-br-md bg-emerald-core text-onyx"
                        : "rounded-bl-md bg-card text-pearl",
                      m.pending && "opacity-70",
                      m.failed && "border border-red-500/60",
                    )}
                  >
                    {m.body}
                    {m.failed && (
                      <p className="mt-1 text-[10px] uppercase tracking-wider">
                        Failed
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
            className="border-t border-gold/15 bg-onyx/95 px-3 py-2 pb-[max(env(safe-area-inset-bottom),0.5rem)]"
          >
            <div className="flex items-end gap-2">
              <textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void send();
                  }
                }}
                rows={1}
                placeholder={`Message ${otherName}`}
                className="max-h-32 flex-1 resize-none rounded-2xl border border-gold/15 bg-card px-4 py-2.5 text-[14px] text-pearl placeholder:text-mist focus:border-emerald-core/60 focus:outline-none"
              />
              <button
                type="submit"
                disabled={!text.trim() || sending}
                className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-br from-emerald-core to-emerald-glow text-onyx transition active:scale-95 disabled:opacity-50"
                aria-label="Send"
              >
                {sending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
              </button>
            </div>
          </form>
        </>
      )}
    </div>
  );
}
