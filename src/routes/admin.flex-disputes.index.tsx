/**
 * /admin/flex-disputes/ — open Flex disputes + auto-confirm visibility (T071).
 * Admin-gated by the parent /admin route. Each row links to the per-match
 * timeline at /admin/flex-disputes/$matchId for void/confirm recovery.
 */
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, Clock, Loader2, Shield } from "lucide-react";
import { listFlexDisputesAdmin, getFlexAutoConfirmStatus } from "@/lib/flex-leagues.functions";
import { AdminSurfaceGuide } from "@/components/admin/AdminSurfaceGuide";

export const Route = createFileRoute("/admin/flex-disputes/")({
  head: () => ({ meta: [{ title: "Flex Disputes · ILWIR Admin" }] }),
  component: FlexDisputesIndex,
});

function FlexDisputesIndex() {
  const listFn = useServerFn(listFlexDisputesAdmin);
  const statusFn = useServerFn(getFlexAutoConfirmStatus);
  const {
    data: disputes,
    isLoading: listLoading,
    error: listError,
  } = useQuery({
    queryKey: ["admin-flex-disputes"],
    queryFn: () => listFn(),
    retry: false,
  });
  const { data: autoConfirm } = useQuery({
    queryKey: ["admin-flex-autoconfirm"],
    queryFn: () => statusFn(),
    retry: false,
  });
  const rows = (disputes as { disputes?: any[] } | undefined)?.disputes ?? [];

  return (
    <main className="mx-auto max-w-4xl px-5 py-10">
      <Link
        to="/admin"
        className="mb-6 inline-flex items-center gap-1.5 text-[11px] text-mist hover:text-pearl"
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> Back to Admin
      </Link>
      <div className="flex items-center gap-3">
        <Shield className="h-6 w-6 text-emerald-glow" aria-hidden="true" />
        <h1 className="font-display text-2xl font-black text-pearl">Flex Disputes</h1>
      </div>

      <AdminSurfaceGuide entryId="flex-disputes" className="mt-4" />

      <section
        aria-label="Auto-confirm status"
        className="mt-6 flex flex-wrap items-center gap-2 rounded-2xl border border-border bg-card/60 p-4 text-[11px] text-mist"
      >
        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
        <span>
          Auto-confirm settles results unconfirmed after{" "}
          {autoConfirm?.threshold_hours ?? 48}h
        </span>
        <span aria-hidden>·</span>
        <span>
          Last auto-settle:{" "}
          {autoConfirm?.last_auto_confirmed_at
            ? new Date(autoConfirm.last_auto_confirmed_at).toLocaleString()
            : "none recorded"}
        </span>
        <span aria-hidden>·</span>
        <span>Overdue now: {autoConfirm?.pending_overdue_count ?? "—"}</span>
      </section>

      {listLoading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="h-6 w-6 animate-spin text-emerald-glow" />
        </div>
      ) : listError ? (
        <div className="mt-8 rounded-2xl border border-rose-500/40 bg-rose-500/10 p-5 text-sm text-rose-200">
          {(listError as any)?.message ?? "Failed to load disputes"}
        </div>
      ) : rows.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-border bg-card/40 p-6 text-center text-sm text-muted-foreground">
          No open disputes. 🎉
        </div>
      ) : (
        <ul className="mt-6 space-y-3" data-testid="flex-disputes-list">
          {rows.map((d: any) => (
            <li key={d.match_id}>
              <Link
                to="/admin/flex-disputes/$matchId"
                params={{ matchId: d.match_id }}
                className="flex items-center gap-3 rounded-2xl border border-border bg-card/60 p-4 hover:border-emerald-core/40"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-pearl">
                    {d.league_name ?? "Flex League"}
                    {d.season_name ? ` · ${d.season_name}` : ""}
                  </p>
                  <p className="mt-0.5 font-mono text-[11px] text-mist">
                    {d.match_id.slice(0, 8)}
                    {d.result_status ? ` · result ${d.result_status}` : ""}
                    {d.has_note ? " · has player note" : ""}
                  </p>
                </div>
                <ArrowRight className="h-4 w-4 shrink-0 text-mist" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
