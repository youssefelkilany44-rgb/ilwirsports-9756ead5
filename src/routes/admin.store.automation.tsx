import { FreeProductJourneyPanel } from "@/components/admin/FreeProductJourneyPanel";
import { OmniWorkflowPanel } from "@/components/admin/OmniWorkflowPanel";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { Bot, RefreshCw } from "lucide-react";
import { requireAdminSession } from "@/lib/admin-guard";
import { StoreAdminSurfaceState } from "@/components/admin/StoreAdminSurfaceState";
import { getAutomationJobs } from "@/lib/store-admin.functions";
import type { AutomationJob, AutomationJobState } from "@/lib/automation-jobs";

export const Route = createFileRoute("/admin/store/automation")({
  head: () => ({ meta: [{ title: "Automation · Store · ILWIR" }] }),
  beforeLoad: ({ location }) => requireAdminSession("admin.store.automation", location.pathname),
  component: AutomationPage,
});

const STATE_TONE: Record<AutomationJobState, string> = {
  succeeded: "bg-emerald-500/15 text-emerald-200 ring-emerald-400/30",
  failed: "bg-red-500/15 text-red-100 ring-red-400/40",
  retrying: "bg-amber-500/15 text-amber-100 ring-amber-400/40",
  running: "bg-blue-500/15 text-blue-100 ring-blue-400/40",
  queued: "bg-zinc-500/15 text-zinc-200 ring-zinc-400/30",
  unknown: "bg-zinc-500/15 text-zinc-200 ring-zinc-400/30",
};

const STATE_BLURB: Record<AutomationJobState, string> = {
  succeeded: "Delivery acknowledged; not a payment-state assertion.",
  failed: "Needs a human.",
  retrying: "A retry was explicitly recorded.",
  running: "Attempted, outcome pending.",
  queued: "Recorded, not yet attempted.",
  unknown: "Delivery outcome or signature verification is missing.",
};

function AutomationPage() {
  const fetchJobs = useServerFn(getAutomationJobs);
  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ["admin", "store", "automation"],
    queryFn: () => fetchJobs(),
    staleTime: 30_000,
  });
  const jobs = (data?.jobs ?? []) as AutomationJob[];
  const summary = data?.summary;

  return (
    <div className="mx-auto w-full max-w-3xl p-6 md:p-10">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-3">
            <Bot className="h-6 w-6 text-emerald-300" aria-hidden />
            <h1 className="font-display text-2xl font-bold text-foreground">Webhook deliveries</h1>
          </div>
          <p className="mt-1 max-w-[62ch] text-[13px] text-muted-foreground">
            Recent provider delivery outcomes.
          </p>
        </div>
        <button
          type="button"
          onClick={() => refetch()}
          disabled={isFetching}
          className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-full border border-border px-3 text-[11.5px] font-semibold text-muted-foreground transition hover:text-foreground disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} aria-hidden />
          Refresh
        </button>
      </div>

      {summary && summary.total > 0 && (
        <div className="mt-4 flex flex-wrap gap-2" role="status" aria-label="Job summary">
          {(Object.keys(STATE_TONE) as AutomationJobState[]).map((state) => (
            <span
              key={state}
              className={`rounded-full px-3 py-1 text-xs font-semibold ring-1 ${STATE_TONE[state]}`}
            >
              {summary[state]} {state}
            </span>
          ))}
        </div>
      )}

      <div className="mt-4" data-testid="automation-jobs">
        <StoreAdminSurfaceState
          surfaceId="admin-store-automation"
          surfaceName="Automation jobs"
          isLoading={isLoading}
          error={error}
          isEmpty={jobs.length === 0}
          emptyTitle={summary ? "No jobs in the window" : "Jobs unavailable"}
          emptyMessage={
            summary
              ? "No webhook deliveries recently. Jobs appear here the moment the rail speaks."
              : "The job ledger could not be read. That is not the same as a quiet shop."
          }
          onRetry={() => refetch()}
        >
          <div className="overflow-x-auto rounded-2xl border border-border">
            <ul className="min-w-[320px] divide-y divide-border/60">
              {jobs.map((job) => (
                <li key={job.id} className="bg-card/60 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-medium text-foreground">{job.name}</span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider ring-1 ${STATE_TONE[job.state]}`}
                      title={STATE_BLURB[job.state]}
                    >
                      {job.state}
                    </span>
                  </div>
                  <p className="mt-1 text-[12.5px] leading-relaxed text-foreground/75">
                    {job.detail}
                  </p>
                  <p className="mt-1 text-[11.5px] text-muted-foreground">
                    {new Date(job.updatedAt).toLocaleString()}
                    {job.orderId && (
                      <>
                        {" · "}
                        <Link
                          to={"/admin/orders/$id" as any}
                          params={{ id: job.orderId } as any}
                          className="text-emerald-300 underline-offset-2 hover:underline"
                        >
                          order #{job.orderId.slice(0, 8)}
                        </Link>
                      </>
                    )}
                  </p>
                </li>
              ))}
            </ul>
          </div>
          <p className="mt-3 text-[11.5px] text-muted-foreground">
            Administrative changes: {" "}
            <Link
              to={"/admin/store/audit-trail" as any}
              className="text-emerald-300 underline-offset-2 hover:underline"
            >
              Audit trail
            </Link>
            .
          </p>
        </StoreAdminSurfaceState>
      </div>
      <OmniWorkflowPanel />
      <FreeProductJourneyPanel />
    </div>
  );
}
