import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowLeft, Inbox, Loader2, ShieldAlert } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { safeSubscribe, safeRemoveChannel } from "@/integrations/supabase/safe-channel";
import { useIsAdmin } from "@/lib/use-is-admin";
import { SupportChat } from "@/components/support/SupportChat";
import { BackButton } from "@/components/navigation/BackButton";

export const Route = createFileRoute("/_tabs/chats_/admin-support")({
  head: () => ({ meta: [{ title: "Support inbox — ILWIR" }] }),
  component: AdminSupportInChats,
});

type ThreadRow = {
  id: string;
  user_id: string;
  last_message_at: string;
  admin_unread_count: number;
  status: string;
};

type Filter = "open" | "waiting" | "resolved" | "all";

function waitingMins(iso: string) {
  const m = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  return `${h}h ${m % 60}m`;
}

function AdminSupportInChats() {
  const isAdmin = useIsAdmin();
  const navigate = useNavigate();
  const [threads, setThreads] = useState<ThreadRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("waiting");

  useEffect(() => {
    if (isAdmin === false) navigate({ to: "/chats" });
  }, [isAdmin, navigate]);

  useEffect(() => {
    if (!isAdmin) return;
    let cancel = false;
    const load = async () => {
      const { data } = await supabase
        .from("support_threads")
        .select("id,user_id,last_message_at,admin_unread_count,status")
        .order("last_message_at", { ascending: false });
      if (cancel) return;
      setThreads((data ?? []) as ThreadRow[]);
      setLoading(false);
    };
    load();
    const ch = supabase
      .channel("chats-admin-support-list")
      .on("postgres_changes", { event: "*", schema: "public", table: "support_threads" }, load);
    safeSubscribe(ch);
    return () => {
      cancel = true;
      safeRemoveChannel(ch);
    };
  }, [isAdmin]);

  const filtered = threads.filter((t) => {
    if (filter === "all") return true;
    if (filter === "resolved") return t.status === "resolved";
    if (filter === "waiting") return t.admin_unread_count > 0 && t.status !== "resolved";
    return t.status !== "resolved";
  });

  if (isAdmin === null) {
    return (
      <div className="grid min-h-dvh place-items-center bg-background">
        <Loader2 className="h-5 w-5 animate-spin text-emerald-glow" />
      </div>
    );
  }
  if (!isAdmin) {
    return (
      <div className="grid min-h-dvh place-items-center bg-background text-mist">
        <div className="text-center">
          <ShieldAlert className="mx-auto h-8 w-8 text-rose-400" />
          <p className="mt-2">Admins only.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="relative min-h-dvh bg-background pb-28">
      <header className="relative z-10 flex items-center gap-3 px-5 pt-5">
        <BackButton fallbackTo="/chats" />
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-emerald-glow">
            Chats · Admin
          </p>
          <h1 className="font-display text-xl font-bold text-pearl">Support inbox</h1>
        </div>
      </header>

      <div className="mt-4 flex items-center gap-2 overflow-x-auto px-5 pb-1 text-sm [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {(["open", "waiting", "resolved", "all"] as Filter[]).map((f) => {
          const active = filter === f;
          return (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`shrink-0 capitalize rounded-full px-3 py-1 transition ${
                active ? "bg-white/[0.08] text-pearl font-semibold" : "text-mist"
              }`}
            >
              {f}
            </button>
          );
        })}
      </div>

      <main className="relative z-10 mx-auto mt-3 grid max-w-5xl gap-4 px-5 md:grid-cols-[300px_1fr]">
        <aside className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03]">
          <div className="flex items-center gap-2 border-b border-white/10 px-3 py-2 text-xs uppercase tracking-wider text-mist">
            <Inbox className="h-3.5 w-3.5" /> {filtered.length} thread
            {filtered.length === 1 ? "" : "s"}
          </div>
          {loading ? (
            <div className="grid place-items-center py-8">
              <Loader2 className="h-4 w-4 animate-spin text-emerald-glow" />
            </div>
          ) : filtered.length === 0 ? (
            <p className="px-3 py-6 text-sm text-mist">No threads in this filter.</p>
          ) : (
            <ul className="max-h-[70dvh] overflow-y-auto">
              {filtered.map((t) => (
                <li key={t.id}>
                  <button
                    onClick={() => setSelected(t.id)}
                    className={`flex w-full items-center justify-between gap-2 border-b border-white/5 px-3 py-3 text-left text-sm transition ${
                      selected === t.id
                        ? "bg-emerald-glow/10 text-pearl"
                        : "text-mist hover:bg-white/[0.04] hover:text-pearl"
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium text-pearl">
                        User {t.user_id.slice(0, 8)}
                      </p>
                      <p className="text-[11px] text-mist">
                        {t.status === "resolved"
                          ? "Resolved · "
                          : `Waiting ${waitingMins(t.last_message_at)} · `}
                        {new Date(t.last_message_at).toLocaleString([], {
                          month: "short",
                          day: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </p>
                    </div>
                    {t.admin_unread_count > 0 && (
                      <span className="rounded-full bg-emerald-glow px-2 py-0.5 text-[10px] font-bold text-onyx">
                        {t.admin_unread_count}
                      </span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </aside>
        <section>
          {selected ? (
            <SupportChat threadId={selected} asRole="admin" />
          ) : (
            <div className="grid h-[60dvh] place-items-center rounded-2xl border border-white/10 bg-white/[0.03] text-mist">
              Select a thread to reply.
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
