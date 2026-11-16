import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Inbox, Loader2, ShieldAlert } from "lucide-react";
import { useAdminSupportThreads } from "@/hooks/useAdminSupportThreads";
import { supportThreadLabel } from "@/lib/support-thread-identity";
import { useIsAdmin } from "@/lib/use-is-admin";
import { SupportChat } from "@/components/support/SupportChat";
import { BackButton } from "@/components/navigation/BackButton";

export const Route = createFileRoute("/_tabs/chats_/admin-support")({
  head: () => ({ meta: [{ title: "Support inbox — ILWIR" }] }),
  component: AdminSupportInChats,
});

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
  const { threads, loading, error, retry } = useAdminSupportThreads(isAdmin === true);
  const [selected, setSelected] = useState<string | null>(null);
  // Surface existing open conversations even after every message is read.
  // The previous "waiting" default made a populated support inbox appear empty.
  const [filter, setFilter] = useState<Filter>("open");

  useEffect(() => {
    if (isAdmin === false) navigate({ to: "/chats" });
  }, [isAdmin, navigate]);

  const filtered = threads.filter((t) => {
    if (filter === "all") return true;
    if (filter === "resolved") return t.status === "resolved";
    if (filter === "waiting") return t.admin_unread_count > 0 && t.status !== "resolved";
    return t.status !== "resolved";
  });
  const selectedThread = threads.find((thread) => thread.id === selected);
  const showConversation = !!selectedThread;
  const backToListRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (showConversation && window.matchMedia("(max-width: 767px)").matches) {
      backToListRef.current?.focus();
    }
  }, [showConversation]);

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

      <div className={`mt-4 items-center gap-2 overflow-x-auto px-4 pb-1 text-sm [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:px-5 ${showConversation ? "hidden md:flex" : "flex"}`}>
        {(["open", "waiting", "resolved", "all"] as Filter[]).map((f) => {
          const active = filter === f;
          return (
            <button
              key={f}
              type="button"
              aria-pressed={active}
              onClick={() => setFilter(f)}
              className={`min-h-11 shrink-0 capitalize rounded-full px-4 py-2 transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-glow ${
                active ? "bg-white/[0.08] text-pearl font-semibold" : "text-mist"
              }`}
            >
              {f}
            </button>
          );
        })}
      </div>

      <main className="relative z-10 mx-auto mt-3 grid max-w-6xl gap-3 px-4 pb-3 md:grid-cols-[minmax(260px,320px)_minmax(0,1fr)] md:gap-4 md:px-5">
        <aside aria-label="Support conversations" className={`min-w-0 overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03] ${showConversation ? "hidden md:block" : "block"}`}>
          <div className="flex items-center gap-2 border-b border-white/10 px-3 py-2 text-xs uppercase tracking-wider text-mist">
            <Inbox className="h-3.5 w-3.5" /> {filtered.length} thread
            {filtered.length === 1 ? "" : "s"}
          </div>
          {loading ? (
            <div className="grid place-items-center py-8">
              <Loader2 className="h-4 w-4 animate-spin text-emerald-glow" />
            </div>
          ) : error ? (
            <div className="space-y-3 px-3 py-6 text-sm">
              <p className="text-rose-200">{error}</p>
              <button
                type="button"
                onClick={retry}
                className="min-h-11 rounded-lg border border-white/10 px-3 text-xs text-pearl"
              >
                Try again
              </button>
            </div>
          ) : filtered.length === 0 ? (
            <p className="px-3 py-6 text-sm text-mist">No threads in this filter.</p>
          ) : (
            <ul className="max-h-[70dvh] overflow-y-auto">
              {filtered.map((t) => (
                <li key={t.id}>
                  <button
                    type="button"
                    id={`support-thread-${t.id}`}
                    aria-pressed={selected === t.id}
                    onClick={() => setSelected(t.id)}
                    className={`flex min-h-16 w-full items-center justify-between gap-2 border-b border-white/5 px-3 py-3 text-left text-sm transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-glow ${
                      selected === t.id
                        ? "bg-emerald-glow/10 text-pearl"
                        : "text-mist hover:bg-white/[0.04] hover:text-pearl"
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium text-pearl">
                        {supportThreadLabel(t)}
                      </p>
                      <p className="text-[11px] text-mist">
                        {t.status === "resolved"
                          ? "Resolved · "
                          : t.admin_unread_count > 0
                            ? `Unread · ${waitingMins(t.last_message_at)} ago · `
                            : "Last activity · "}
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
        <section aria-label="Support conversation" className={`min-w-0 ${showConversation ? "block" : "hidden md:block"}`}>
          {selectedThread ? (
            <>
              <button
                type="button"
                ref={backToListRef}
                onClick={() => {
                  const previousId = selected;
                  setSelected(null);
                  window.requestAnimationFrame(() => {
                    if (previousId) document.getElementById(`support-thread-${previousId}`)?.focus();
                  });
                }}
                className="mb-3 inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/10 px-3 text-sm font-medium text-pearl focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-glow md:hidden"
                aria-label="Back to support conversations"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden /> Back to conversations
              </button>
              <SupportChat
                threadId={selectedThread.id}
                asRole="admin"
                subjectLabel={supportThreadLabel(selectedThread)}
              />
            </>
          ) : (
            <div className="hidden h-[55dvh] place-items-center rounded-2xl border border-white/10 bg-white/[0.03] text-sm text-mist md:grid">
              Choose a conversation to reply.
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
