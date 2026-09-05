import { useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Send, Loader2, ShieldCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { safeSubscribe, safeRemoveChannel } from "@/integrations/supabase/safe-channel";
import { useUserId } from "@/hooks/use-user-id";

type Msg = {
  id: string;
  thread_id: string;
  sender_id: string;
  sender_role: "user" | "admin";
  body: string;
  created_at: string;
};

type Thread = {
  id: string;
  user_id: string;
  user_typing_at: string | null;
  admin_typing_at: string | null;
  user_unread_count: number;
  admin_unread_count: number;
};

interface Props {
  /** When provided (admin mode), opens that specific thread. Otherwise opens or creates the current user's thread. */
  threadId?: string;
  /** Caller's role in this conversation. */
  asRole: "user" | "admin";
}

function fmtTime(iso: string) {
  const d = new Date(iso);
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: true });
}

export function SupportChat({ threadId: threadIdProp, asRole }: Props) {
  const uidMaybe = useUserId();
  const meId = uidMaybe ?? null;
  const [thread, setThread] = useState<Thread | null>(null);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Bootstrap: ensure thread + load messages
  useEffect(() => {
    if (uidMaybe === undefined) return; // auth still hydrating
    let cancel = false;
    (async () => {
      setLoading(true);
      setError(null);
      const uid = meId;
      if (!uid) {
        setError("Please sign in to contact support.");
        setLoading(false);
        return;
      }

      let tid = threadIdProp ?? null;
      let t: Thread | null = null;

      if (tid) {
        const { data } = await supabase
          .from("support_threads")
          .select("*")
          .eq("id", tid)
          .maybeSingle();
        t = (data as Thread) ?? null;
      } else {
        const { data: existing } = await supabase
          .from("support_threads")
          .select("*")
          .eq("user_id", uid)
          .maybeSingle();
        if (existing) {
          t = existing as Thread;
        } else {
          const { data: created, error: insErr } = await supabase
            .from("support_threads")
            .insert({ user_id: uid })
            .select("*")
            .single();
          if (insErr) {
            setError(insErr.message);
            setLoading(false);
            return;
          }
          t = created as Thread;
        }
        tid = t!.id;
      }

      if (cancel || !t) return;
      setThread(t);

      const { data: msgs } = await supabase
        .from("support_messages")
        .select("*")
        .eq("thread_id", t.id)
        .order("created_at", { ascending: true });
      if (cancel) return;
      setMessages((msgs ?? []) as Msg[]);
      setLoading(false);

      // mark this side as read
      await supabase
        .from("support_threads")
        .update(asRole === "user" ? { user_unread_count: 0 } : { admin_unread_count: 0 })
        .eq("id", t.id);
    })();
    return () => {
      cancel = true;
    };
  }, [threadIdProp, asRole, uidMaybe, meId]);

  // Realtime subscriptions
  useEffect(() => {
    if (!thread) return;
    const ch = supabase
      .channel(`support:${thread.id}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "support_messages",
          filter: `thread_id=eq.${thread.id}`,
        },
        (payload) => {
          const m = payload.new as Msg;
          setMessages((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]));
          // mark read on incoming counterparty msg
          if (
            (asRole === "user" && m.sender_role === "admin") ||
            (asRole === "admin" && m.sender_role === "user")
          ) {
            supabase
              .from("support_threads")
              .update(asRole === "user" ? { user_unread_count: 0 } : { admin_unread_count: 0 })
              .eq("id", thread.id);
          }
        },
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "support_threads",
          filter: `id=eq.${thread.id}`,
        },
        (payload) => setThread(payload.new as Thread),
      );
    safeSubscribe(ch);
    return () => {
      safeRemoveChannel(ch);
    };
  }, [thread, asRole]);

  // Auto-scroll
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages.length, thread?.user_typing_at, thread?.admin_typing_at]);

  const counterpartyTyping = useMemo(() => {
    if (!thread) return false;
    const ts = asRole === "user" ? thread.admin_typing_at : thread.user_typing_at;
    if (!ts) return false;
    return Date.now() - new Date(ts).getTime() < 5000;
  }, [thread, asRole]);

  const pingTyping = () => {
    if (!thread) return;
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    const field =
      asRole === "user"
        ? { user_typing_at: new Date().toISOString() }
        : { admin_typing_at: new Date().toISOString() };
    supabase.from("support_threads").update(field).eq("id", thread.id);
    typingTimerRef.current = setTimeout(() => {}, 3000);
  };

  const send = async () => {
    const body = text.trim();
    if (!body || !thread || !meId || sending) return;
    setSending(true);
    setError(null);
    const optimistic: Msg = {
      id: `tmp-${Date.now()}`,
      thread_id: thread.id,
      sender_id: meId,
      sender_role: asRole,
      body,
      created_at: new Date().toISOString(),
    };
    setMessages((p) => [...p, optimistic]);
    setText("");
    const { data, error: insErr } = await supabase
      .from("support_messages")
      .insert({ thread_id: thread.id, sender_id: meId, sender_role: asRole, body })
      .select("*")
      .single();
    if (insErr) {
      setMessages((p) => p.filter((m) => m.id !== optimistic.id));
      setError(insErr.message);
    } else if (data) {
      setMessages((p) => p.map((m) => (m.id === optimistic.id ? (data as Msg) : m)));
    }
    setSending(false);
  };

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center text-mist">
        <Loader2 className="h-5 w-5 animate-spin" />
      </div>
    );
  }
  if (error && !thread) {
    return (
      <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-200">
        {error}
      </div>
    );
  }

  return (
    <div className="flex h-[70dvh] flex-col overflow-hidden rounded-2xl border border-emerald-glow/20 bg-card/40 backdrop-blur-xl">
      <header className="flex items-center gap-2 border-b border-border/60 bg-black/20 px-4 py-3">
        <ShieldCheck className="h-4 w-4 text-emerald-glow" />
        <div className="flex-1">
          <p className="text-sm font-semibold text-pearl">ILWIR Support</p>
          <p className="text-[11px] text-mist">
            {counterpartyTyping ? (
              <span className="text-emerald-glow">typing…</span>
            ) : asRole === "user" ? (
              "We usually reply within a few hours"
            ) : (
              `Thread #${thread!.id.slice(0, 8)}`
            )}
          </p>
        </div>
      </header>

      <div ref={scrollRef} className="flex-1 space-y-2 overflow-y-auto px-4 py-3">
        {messages.length === 0 && (
          <p className="py-12 text-center text-sm text-mist">
            {asRole === "user"
              ? "Send your first message — we're here to help."
              : "No messages yet."}
          </p>
        )}
        <AnimatePresence initial={false}>
          {messages.map((m) => {
            const mine = m.sender_role === asRole;
            return (
              <motion.div
                key={m.id}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ type: "spring", stiffness: 380, damping: 30 }}
                className={`flex ${mine ? "justify-end" : "justify-start"}`}
              >
                <div
                  className={`max-w-[78%] rounded-2xl px-3 py-2 text-sm ${
                    mine
                      ? "bg-emerald-glow/20 text-pearl border border-emerald-glow/40"
                      : "bg-black/30 text-pearl border border-border/60"
                  }`}
                >
                  <p className="whitespace-pre-wrap break-words">{m.body}</p>
                  <p className="mt-1 text-right text-[10px] text-mist">{fmtTime(m.created_at)}</p>
                </div>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>

      {error && (
        <div className="border-t border-rose-500/30 bg-rose-500/10 px-4 py-2 text-xs text-rose-200">
          {error}
        </div>
      )}

      <div className="sticky bottom-0 z-10 flex items-end gap-2 border-t border-border/60 bg-black/95 p-3 pb-[calc(env(safe-area-inset-bottom,0px)+1rem)] backdrop-blur-md">
        <textarea
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            pingTyping();
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              send();
            }
          }}
          rows={1}
          placeholder={asRole === "user" ? "Describe your issue…" : "Reply to user…"}
          className="max-h-32 flex-1 resize-none rounded-xl border border-border/60 bg-card/60 px-3 py-2 text-sm text-pearl placeholder:text-mist focus:border-emerald-glow/60 focus:outline-none"
        />
        <button
          onClick={send}
          disabled={!text.trim() || sending}
          className="grid h-10 w-10 place-items-center rounded-xl bg-emerald-glow text-black transition hover:scale-105 disabled:opacity-40"
          aria-label="Send"
        >
          {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
        </button>
      </div>
    </div>
  );
}
