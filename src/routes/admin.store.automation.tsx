import { StoreBackgroundJobsPanel } from "@/components/admin/StoreBackgroundJobsPanel";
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
  observed: "bg-blue-500/15 text-blue-100 ring-blue-400/30",
  failed: "bg-red-500/15 text-red-100 ring-red-400/40",
  unknown: "bg-zinc-500/15 text-zinc-200 ring-zinc-400/30",
};

const STATE_LABEL: Record<AutomationJobState, string> = {
  observed: "Status recorded",
  failed: "Failure recorded",
  unknown: "Unknown outcome",
};

const STATE_BLURB: Record<AutomationJobState, string> = {
  observed:
    "Recorded signature and HTTP fields; delivery, payment and job completion remain unverified.",
  failed:
    "A signature, HTTP or internal-step failure was recorded; overall execution is unverified.",
  unknown: "The observation does not establish an execution outcome.",
};

function AutomationPage() {
  const fetchJobs = useServerFn(getAutomationJobs);
  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ["admin", "store", "automation"],
    queryFn: () => fetchJobs(),
    staleTime: 30_000,
  });
  const jobs = (error ? [] : (data?.jobs ?? [])) as AutomationJob[];
  const summary = error ? undefined : data?.summary;

  return (
    <div className="mx-auto w-full max-w-3xl p-6 md:p-10">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-3">
            <Bot className="h-6 w-6 text-emerald-300" aria-hidden />
            <h1 className="font-display text-2xl font-bold text-foreground">
              Webhook observations
            </h1>
          </div>
          <p className="mt-1 max-w-[62ch] text-[13px] text-muted-foreground">
            Recorded inbound requests and internal notes. Provider origin is unverified.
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

      {summary && (
        <p className="mt-4 text-xs leading-relaxed text-muted-foreground">
          {summary.total} observation rows shown, limited to the latest {data?.limit ?? 100}.
          {data?.has_more ? " More rows exist beyond this sample." : ""} Counts do not represent
          unique deliveries or background jobs. Delivery, payment, fulfilment and job completion
          require separate evidence.
        </p>
      )}
      {summary && summary.total > 0 && (
        <div className="mt-3 flex flex-wrap gap-2" role="status" aria-label="Observation summary">
          {(Object.keys(STATE_TONE) as AutomationJobState[]).map((state) => (
            <span
              key={state}
              className={`rounded-full px-3 py-1 text-xs font-semibold ring-1 ${STATE_TONE[state]}`}
            >
              {summary[state]} {STATE_LABEL[state].toLowerCase()}
            </span>
          ))}
        </div>
      )}

      <div className="mt-4" data-testid="automation-jobs">
        <StoreAdminSurfaceState
          surfaceId="admin-store-automation"
          surfaceName="Webhook observations"
          isLoading={isLoading}
          error={error}
          isEmpty={jobs.length === 0}
          emptyTitle={summary ? "No observation rows" : "Observations unavailable"}
          emptyMessage={
            summary
              ? "No rows were returned from the observation ledger. Provider traffic and background-job status remain unverified."
              : "The observation ledger could not be read. Provider and job outcomes are unknown."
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
                      {STATE_LABEL[job.state]}
                    </span>
                  </div>
                  <p className="mt-1 text-[12.5px] leading-relaxed text-foreground/75">
                    {job.detail}
                  </p>
                  <p className="mt-1 text-[11.5px] text-muted-foreground">
                    Origin unverified · Signature{" "}
                    {job.signatureValid === true
                      ? "recorded valid"
                      : job.signatureValid === false
                        ? "recorded invalid"
                        : "unknown"}
                    {" · "}
                    {job.httpStatus === null
                      ? "HTTP outcome unknown"
                      : `HTTP ${job.httpStatus} recorded`}
                  </p>
                  <p className="mt-1 text-[11.5px] text-muted-foreground">
                    Recorded{" "}
                    {Number.isFinite(Date.parse(job.updatedAt))
                      ? `${new Date(job.updatedAt).toLocaleString("en-MY", { timeZone: "Asia/Kuala_Lumpur" })} MYT`
                      : "at an unknown time"}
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
            Administrative changes:{" "}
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
      <StoreBackgroundJobsPanel />
      <OmniWorkflowPanel />
      <FreeProductJourneyPanel />
    </div>
  );
}
