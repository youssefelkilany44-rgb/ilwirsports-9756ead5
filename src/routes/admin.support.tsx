import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { ArrowLeft, Inbox, Loader2, ShieldAlert } from "lucide-react";
import { useAdminSupportThreads } from "@/hooks/useAdminSupportThreads";
import { supportThreadLabel } from "@/lib/support-thread-identity";
import { useIsAdmin } from "@/lib/use-is-admin";
import { SupportChat } from "@/components/support/SupportChat";
import { requireAdminSession } from "@/lib/admin-guard";
import { AdminSurfaceGuide } from "@/components/admin/AdminSurfaceGuide";
import { BackButton } from "@/components/navigation/BackButton";

export const Route = createFileRoute("/admin/support")({
  beforeLoad: async ({ location }) => {
    await requireAdminSession("admin.support.beforeLoad", location.pathname);
  },

  head: () => ({ meta: [{ title: "Support inbox — Admin" }] }),
  component: AdminSupportPage,
});

export function AdminSupportPage({ threadId }: { threadId?: string }) {
  const isAdmin = useIsAdmin();
  const navigate = useNavigate();
  const { threads, loading, error, retry } = useAdminSupportThreads(isAdmin === true);

  useEffect(() => {
    if (isAdmin === false) navigate({ to: "/" });
  }, [isAdmin, navigate]);

  const selectedThread = threads.find((thread) => thread.id === threadId);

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
    <div className="relative min-h-dvh bg-background pb-10">
      <div className="px-5 pt-5">
        <AdminSurfaceGuide routePattern="/admin/support" />
      </div>
      <header className="relative z-10 flex items-center gap-3 px-5 pt-5">
        <BackButton fallbackTo="/chats" />
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-emerald-glow">
            Admin
          </p>
          <h1 className="font-display text-2xl font-bold text-pearl">Support inbox</h1>
        </div>
      </header>

      <main className="relative z-10 mx-auto mt-4 grid max-w-5xl gap-4 px-5 md:grid-cols-[280px_1fr]">
        <aside className="overflow-hidden rounded-2xl border border-border/60 bg-card/40 backdrop-blur-xl">
          <div className="flex items-center gap-2 border-b border-border/60 px-3 py-2 text-xs uppercase tracking-wider text-mist">
            <Inbox className="h-3.5 w-3.5" /> Threads ({threads.length})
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
                className="min-h-11 rounded-lg border border-border px-3 text-xs text-pearl"
              >
                Try again
              </button>
            </div>
          ) : threads.length === 0 ? (
            <p className="px-3 py-6 text-sm text-mist">No support threads yet.</p>
          ) : (
            <ul className="max-h-[70dvh] overflow-y-auto">
              {threads.map((t) => (
                <li key={t.id}>
                  <button
                    onClick={() => navigate({ to: "/admin/support/$threadId" as never, params: { threadId: t.id } as never })}
                    className={`flex w-full items-center justify-between gap-2 border-b border-border/40 px-3 py-2 text-left text-sm transition ${
                      threadId === t.id
                        ? "bg-emerald-glow/10 text-pearl"
                        : "text-mist hover:bg-card/60 hover:text-pearl"
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium">{supportThreadLabel(t)}</p>
                      <p className="text-[11px] text-mist">
                        {new Date(t.last_message_at).toLocaleString()}
                      </p>
                    </div>
                    {t.admin_unread_count > 0 && (
                      <span className="rounded-full bg-emerald-glow px-2 py-0.5 text-[10px] font-bold text-black">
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
          {selectedThread ? (
            <SupportChat
              threadId={selectedThread.id}
              asRole="admin"
              subjectLabel={supportThreadLabel(selectedThread)}
            />
          ) : (
            <div className="grid h-[70dvh] place-items-center rounded-2xl border border-border/60 bg-card/40 text-mist">
              {threadId && !loading ? "Thread not found or unavailable." : "Select a thread to reply."}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
