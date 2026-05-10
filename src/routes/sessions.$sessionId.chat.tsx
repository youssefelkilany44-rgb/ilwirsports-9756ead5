import { createFileRoute, redirect, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Send, Loader2, Lock } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/sessions/$sessionId/chat")({
  beforeLoad: async () => {
    if (typeof window === "undefined") return;
    const { data } = await supabase.auth.getSession();
    if (!data.session) throw redirect({ to: "/login" });
  },
  head: () => ({ meta: [{ title: "Session Chat — ILWIR" }] }),
  component: ChatPage,
});

type Msg = {
  id: string;
  user_id: string;
  body: string | null;
  media_url: string | null;
  created_at: string;
  profiles?: { display_name: string | null; avatar_url: string | null } | null;
};

function ChatPage() {
  const { sessionId } = Route.useParams();
  const [messages, setMessages] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [meId, setMeId] = useState<string | null>(null);
  const [sessionTitle, setSessionTitle] = useState<string>("Session Chat");
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const profileCache = useRef<Map<string, Msg["profiles"]>>(new Map());

  useEffect(() => {
    let active = true;
    let channel: ReturnType<typeof supabase.channel> | null = null;

    (async () => {
      const { data: u } = await supabase.auth.getUser();
      if (!active) return;
      const uid = u.user?.id ?? null;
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
      setSessionTitle(s.title ?? "Session Chat");

      // Permission: host OR joined participant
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
      if (!canAccess) {
        setLoading(false);
        return;
      }

      // Initial messages
      const { data: msgs } = await supabase
        .from("session_chat_messages")
        .select("id, user_id, body, media_url, created_at")
        .eq("session_id", sessionId)
        .order("created_at", { ascending: true })
        .limit(200);

      const ids = Array.from(new Set((msgs ?? []).map((m) => m.user_id)));
      const profileMap = new Map<string, Msg["profiles"]>();
      if (ids.length) {
        const { data: profs } = await supabase
          .from("profiles")
          .select("id, display_name, avatar_url")
          .in("id", ids);
        for (const p of profs ?? []) {
          profileMap.set(p.id, { display_name: p.display_name, avatar_url: p.avatar_url });
          profileCache.current.set(p.id, { display_name: p.display_name, avatar_url: p.avatar_url });
        }
      }

      if (!active) return;
      setMessages(
        (msgs ?? []).map((m) => ({ ...m, profiles: profileMap.get(m.user_id) ?? null })),
      );
      setLoading(false);

      // Realtime subscription scoped to this session_id
      channel = supabase
        .channel(`session-chat-${sessionId}`)
        .on(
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
                .select("display_name, avatar_url")
                .eq("id", m.user_id)
                .maybeSingle();
              prof = p ?? null;
              if (prof) profileCache.current.set(m.user_id, prof);
            }
            setMessages((prev) =>
              prev.some((x) => x.id === m.id) ? prev : [...prev, { ...m, profiles: prof }],
            );
          },
        )
        .on(
          "postgres_changes",
          {
            event: "DELETE",
            schema: "public",
            table: "session_chat_messages",
            filter: `session_id=eq.${sessionId}`,
          },
          (payload) => {
            const oldId = (payload.old as { id: string }).id;
            setMessages((prev) => prev.filter((m) => m.id !== oldId));
          },
        )
        .subscribe();
    })();

    return () => {
      active = false;
      if (channel) supabase.removeChannel(channel);
    };
  }, [sessionId]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages.length]);

  async function send() {
    const body = text.trim();
    if (!body || !meId || sending) return;
    setSending(true);
    const { error } = await supabase
      .from("session_chat_messages")
      .insert({ session_id: sessionId, user_id: meId, body });
    setSending(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    setText("");
  }

  return (
    <div className="flex min-h-screen flex-col bg-background pb-[calc(env(safe-area-inset-bottom)+72px)]">
      <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-border bg-background/85 px-4 py-3 backdrop-blur">
        <Link
          to="/sessions/$sessionId"
          params={{ sessionId }}
          className="grid h-9 w-9 place-items-center rounded-full border border-border bg-card text-mist"
        >
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <div className="min-w-0 flex-1">
          <p className="truncate font-display text-base font-bold text-pearl">{sessionTitle}</p>
          <p className="text-[10px] uppercase tracking-[0.24em] text-mist">Session chat</p>
        </div>
      </header>

      {loading ? (
        <div className="flex flex-1 items-center justify-center text-mist">
          <Loader2 className="h-5 w-5 animate-spin" />
        </div>
      ) : allowed === false ? (
        <div className="m-5 flex flex-col items-center gap-3 rounded-2xl border border-border bg-card p-8 text-center">
          <Lock className="h-6 w-6 text-emerald-core" />
          <p className="font-display text-lg font-bold text-pearl">Players only</p>
          <p className="text-sm text-mist">
            Join this session to unlock its chat with the rest of the players.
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
          <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-4">
            {messages.length === 0 ? (
              <div className="mt-16 text-center text-sm text-mist">
                No messages yet. Say salam to your team.
              </div>
            ) : (
              <ul className="space-y-3">
                {messages.map((m, i) => {
                  const mine = m.user_id === meId;
                  const prev = messages[i - 1];
                  const showHeader = !prev || prev.user_id !== m.user_id;
                  return (
                    <li
                      key={m.id}
                      className={`flex ${mine ? "justify-end" : "justify-start"}`}
                    >
                      <div className={`flex max-w-[78%] gap-2 ${mine ? "flex-row-reverse" : ""}`}>
                        {!mine && (
                          <div className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-emerald-core/20 text-[11px] font-bold text-emerald-glow">
                            {m.profiles?.display_name?.[0]?.toUpperCase() ?? "?"}
                          </div>
                        )}
                        <div>
                          {!mine && showHeader && (
                            <p className="mb-1 px-1 text-[10px] font-bold uppercase tracking-[0.2em] text-mist">
                              {m.profiles?.display_name ?? "Player"}
                            </p>
                          )}
                          <div
                            className={`rounded-2xl px-3.5 py-2 text-sm leading-relaxed ${
                              mine
                                ? "bg-gradient-emerald text-primary-foreground"
                                : "border border-border bg-card text-pearl"
                            }`}
                          >
                            {m.body}
                          </div>
                          <p
                            className={`mt-1 text-[9px] uppercase tracking-[0.2em] text-mist ${
                              mine ? "text-right" : ""
                            }`}
                          >
                            {new Date(m.created_at).toLocaleTimeString(undefined, {
                              hour: "numeric",
                              minute: "2-digit",
                            })}
                          </p>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
            className="fixed inset-x-0 bottom-0 z-30 flex items-center gap-2 border-t border-border bg-background/90 p-3 pb-[calc(env(safe-area-inset-bottom)+12px)] backdrop-blur"
          >
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Type a message…"
              maxLength={2000}
              className="flex-1 rounded-full border border-border bg-card px-4 py-3 text-sm text-pearl placeholder:text-mist focus:border-emerald-core focus:outline-none"
            />
            <button
              type="submit"
              disabled={!text.trim() || sending}
              className="grid h-11 w-11 place-items-center rounded-full bg-gradient-emerald text-primary-foreground shadow-emerald-soft disabled:opacity-50"
            >
              {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            </button>
          </form>
        </>
      )}
    </div>
  );
}
