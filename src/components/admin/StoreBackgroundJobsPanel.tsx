import { useId, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useUserId } from "@/hooks/use-user-id";
import { listStoreBackgroundJobs } from "@/lib/store-background-jobs.functions";
import {
  backgroundJobsResult,
  PAID_DELIVERY_STATE_LABEL,
  PAID_DELIVERY_STATE_NOTE,
} from "@/lib/store/background-jobs";

const button =
  "min-h-11 rounded-lg border border-border px-4 py-2 text-sm font-semibold transition hover:bg-muted disabled:opacity-50";
const time = (value: string) =>
  new Intl.DateTimeFormat("en-MY", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kuala_Lumpur",
  }).format(new Date(value)) + " MYT";

export function StoreBackgroundJobsPanel() {
  const actorId = useUserId();
  if (!actorId) return null;
  // Identity changes unmount the page/cursor state, including A -> B -> A.
  return <JobsForActor key={actorId} actorId={actorId} />;
}

function JobsForActor({ actorId }: { actorId: string }) {
  const scope = useId();
  const heading = `paid-job-heading-${scope}`;
  const read = useServerFn(listStoreBackgroundJobs);
  const [cursors, setCursors] = useState<string[]>([]);
  const before = cursors.at(-1);
  const query = useQuery({
    queryKey: ["admin", actorId, "paid-delivery-jobs", scope, before ?? "first"],
    queryFn: async () =>
      backgroundJobsResult.parse(
        await read({ data: { family: "paid_delivery", limit: 25, before } }),
      ),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  const restricted =
    query.error instanceof Error && query.error.message === "Admin access required";
  return (
    <section
      className="mt-8 space-y-4 rounded-2xl border border-border bg-card p-4 sm:p-6"
      aria-labelledby={heading}
    >
      <header className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id={heading} className="text-lg font-bold text-foreground">
            Paid-order message jobs
          </h2>
          <button
            type="button"
            className={button}
            disabled={query.isFetching}
            onClick={() => void query.refetch()}
          >
            Refresh jobs
          </button>
        </div>
        <p className="text-sm leading-relaxed text-muted-foreground">
          Receipt and merchant-message job records. Other job families are outside this view.
          Recorded acceptance does not verify inbox delivery, and a lease is not a worker heartbeat.
        </p>
      </header>
      {query.isPending || query.isFetching ? (
        <p role="status">Loading job records…</p>
      ) : query.isError ? (
        <div role="alert" className="space-y-2 text-sm">
          <p>
            {restricted
              ? "Admin access is required to read job records."
              : "Job history is unavailable. No job outcome has been verified."}
          </p>
          <button type="button" className={button} onClick={() => void query.refetch()}>
            Retry read
          </button>
        </div>
      ) : (
        <>
          <p role="status" className="text-xs text-muted-foreground">
            {query.data.returned} job records on this page · Checked {time(query.data.checked_at)}.
            {query.data.has_more ? " More rows exist beyond this page." : ""}
          </p>
          {query.data.jobs.length === 0 ? (
            <p className="text-sm">
              No job rows were returned for this page. Worker health and message delivery remain
              unverified.
            </p>
          ) : (
            <ul className="divide-y divide-border rounded-xl border border-border">
              {query.data.jobs.map((job) => (
                <li key={job.id} className="space-y-2 p-4 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-semibold">
                      {job.kind === "buyer_receipt" ? "Buyer receipt" : "Merchant message"}
                    </h3>
                    <span className="rounded-full bg-muted px-3 py-1 text-xs">
                      {PAID_DELIVERY_STATE_LABEL[job.recorded_status]}
                    </span>
                  </div>
                  <p>{PAID_DELIVERY_STATE_NOTE[job.recorded_status]}</p>
                  <p className="text-xs text-muted-foreground">
                    {job.attempts} attempts recorded · Created {time(job.created_at)}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Next-attempt field: {time(job.next_attempt_at)}. This is a stored schedule, not
                    proof of dispatch.
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {job.lease_observation === "not_recorded"
                      ? "No lease expiry recorded."
                      : `Lease ${job.lease_observation === "expired" ? "expired" : "not expired"} when checked · ${time(job.lease_expires_at!)}.`}
                    {job.diagnostic_recorded
                      ? " A diagnostic is recorded; private details are not shown."
                      : ""}
                  </p>
                </li>
              ))}
            </ul>
          )}
          <nav aria-label="Job history pages" className="flex flex-wrap gap-2">
            <button
              type="button"
              className={button}
              disabled={cursors.length === 0}
              onClick={() => setCursors((values) => values.slice(0, -1))}
            >
              Previous jobs
            </button>
            <button
              type="button"
              className={button}
              disabled={!query.data.has_more || !query.data.next_before}
              onClick={() => {
                const next = query.data.next_before;
                if (next) setCursors((values) => [...values, next]);
              }}
            >
              Next jobs
            </button>
            {cursors.length > 0 && (
              <button type="button" className={button} onClick={() => setCursors([])}>
                Latest jobs
              </button>
            )}
          </nav>
        </>
      )}
    </section>
  );
}
