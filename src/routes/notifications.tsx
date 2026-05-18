import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, BellOff, Inbox, RefreshCw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { listMyAccessRequests } from "@/lib/sessions.functions";
import { MySessionAccessRequestsSection } from "@/components/sessions/MySessionAccessRequestsSection";
import { NotificationListSkeleton } from "@/components/notifications/NotificationListSkeleton";
import { useIsAuthLapsed } from "@/lib/auth-lapse";
import { AuthLapseEmpty } from "@/components/AuthLapseEmpty";

export const Route = createFileRoute("/notifications")({
  beforeLoad: async () => {
    if (typeof window === "undefined") return;
    const { data } = await supabase.auth.getSession();
    if (!data.session) throw redirect({ to: "/login" });
  },
  head: () => ({ meta: [{ title: "Notifications — ILWIR" }] }),
  component: NotificationsPage,
});

function NotificationsPage() {
  const qc = useQueryClient();
  const listFn = useServerFn(listMyAccessRequests);
  const lapsed = useIsAuthLapsed();
  const { data, isLoading, isRefetching, refetch } = useQuery({
    queryKey: ["my-access-requests"],
    queryFn: async () => {
      try {
        const result = await listFn({ data: { limit: 50 } });
        return Array.isArray(result) ? result : [];
      } catch {
        return [];
      }
    },
    // Skip the fetch while auth is lapsed so the skeleton doesn't flash
    // before <AuthLapseEmpty /> takes over.
    enabled: !lapsed,
  });
  const rows = (data ?? []) as unknown[];

  return (
    <div className="min-h-screen pb-[calc(var(--bottom-nav-h)+4rem)]">
      <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-border/60 bg-background/80 px-4 py-3 backdrop-blur-xl">
        <Link to="/" aria-label="Back" className="-ml-1 p-2">
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <h1 className="font-display text-lg font-semibold tracking-tight">Notifications</h1>
      </header>

      {lapsed ? (
        <AuthLapseEmpty />
      ) : isLoading ? (
        <NotificationListSkeleton />
      ) : rows.length === 0 ? (
        <div className="mt-16 flex flex-col items-center gap-3 px-6 text-center">
          <div className="grid h-14 w-14 place-items-center rounded-full bg-card text-mist">
            <BellOff className="h-6 w-6" />
          </div>
          <h2 className="font-display text-base font-semibold">You're all caught up</h2>
          <p className="max-w-xs text-sm text-mist">
            Updates on your session access requests, invites and activity will appear here.
          </p>
          <div className="mt-2 flex items-center gap-2">
            <button
              onClick={() => refetch()}
              disabled={isRefetching}
              className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-pearl transition hover:bg-card/80 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isRefetching ? "animate-spin" : ""}`} />
              Refresh requests
            </button>
            <Link
              to="/sessions"
              className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-pearl"
            >
              <Inbox className="h-3.5 w-3.5" /> Browse sessions
            </Link>
          </div>
        </div>
      ) : (
        <MySessionAccessRequestsSection />
      )}
    </div>
  );
}
