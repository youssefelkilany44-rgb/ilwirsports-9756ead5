import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowLeft, Inbox, Loader2, ShieldAlert } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { safeSubscribe, safeRemoveChannel } from "@/integrations/supabase/safe-channel";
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

type ThreadRow = {
  id: string;
  user_id: string;
  last_message_at: string;
  admin_unread_count: number;
  status: string;
};

function AdminSupportPage() {
  const isAdmin = useIsAdmin();
  const navigate = useNavigate();
  const [threads, setThreads] = useState<ThreadRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<string | null>(null);

  useEffect(() => {
    if (isAdmin === false) navigate({ to: "/" });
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
      .channel("admin-support-list")
      .on("postgres_changes", { event: "*", schema: "public", table: "support_threads" }, load);
    safeSubscribe(ch);
    return () => {
      cancel = true;
      safeRemoveChannel(ch);
    };
  }, [isAdmin]);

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
          ) : threads.length === 0 ? (
            <p className="px-3 py-6 text-sm text-mist">No support threads yet.</p>
          ) : (
            <ul className="max-h-[70dvh] overflow-y-auto">
              {threads.map((t) => (
                <li key={t.id}>
                  <button
                    onClick={() => setSelected(t.id)}
                    className={`flex w-full items-center justify-between gap-2 border-b border-border/40 px-3 py-2 text-left text-sm transition ${
                      selected === t.id
                        ? "bg-emerald-glow/10 text-pearl"
                        : "text-mist hover:bg-card/60 hover:text-pearl"
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium">User {t.user_id.slice(0, 8)}</p>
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
          {selected ? (
            <SupportChat threadId={selected} asRole="admin" />
          ) : (
            <div className="grid h-[70dvh] place-items-center rounded-2xl border border-border/60 bg-card/40 text-mist">
              Select a thread to reply.
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
