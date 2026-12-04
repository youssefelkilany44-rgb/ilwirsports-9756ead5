/** Admin-only daily article reality check, independent from the public home feed. */
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useCallback } from "react";
import { BookOpen, RefreshCw } from "lucide-react";
import { getHomeArticleAgentPulse } from "@/lib/article-agent-home-pulse.functions";

function nextHourlyAutopilotWindowMyt(nowIso: string): string {
  const now = new Date(nowIso);
  if (Number.isNaN(now.getTime())) return ":17 hourly MYT";
  const next = new Date(now.getTime());
  if (next.getUTCMinutes() >= 17) {
    next.setUTCHours(next.getUTCHours() + 1, 17, 0, 0);
  } else {
    next.setUTCMinutes(17, 0, 0);
  }
  return next.toLocaleTimeString("en-MY", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Kuala_Lumpur",
  }) + " MYT";
}

export function HomeArticleAgentTodayCard() {
  const read = useServerFn(getHomeArticleAgentPulse);
  const run = useCallback(() => read(), [read]);
  const q = useQuery({
    queryKey: ["home-staff-article-agent-day"],
    queryFn: run,
    staleTime: 30_000,
    gcTime: 300_000,
    refetchInterval: 60_000,
    refetchOnWindowFocus: false,
    retry: false,
  });
  const data = q.data;
  const activeRuns = data?.runs.ok ? data.runs.value.total : 0;
  return (
    <section
      data-testid="home-article-agent-pulse"
      aria-label="Article Agent daily report"
      className="space-y-3 rounded-2xl border border-emerald-400/20 bg-card p-4"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <BookOpen aria-hidden className="h-4 w-4 text-emerald-300" />
              Article Agent · Today
            </h2>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
              <span aria-hidden className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
              {q.isFetching ? "Syncing…" : activeRuns > 0 ? "Active today" : "Live · Standby"}
            </span>
          </div>
          <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
            Actual saved database receipts for Malaysia's calendar day · auto-syncs every 60s.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void q.refetch()}
          disabled={q.isFetching}
          aria-label="Refresh article agent daily report"
          className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-emerald-400/20 text-emerald-200 disabled:opacity-40"
        >
          <RefreshCw aria-hidden className={`h-4 w-4 ${q.isFetching ? "animate-spin" : ""}`} />
        </button>
      </div>
      {q.isPending && (
        <p role="status" className="text-xs text-muted-foreground">
          Reading article receipts…
        </p>
      )}
      {q.isError && (
        <p role="alert" className="text-xs text-rose-200">
          Article receipts could not be loaded; no publication count is confirmed.
        </p>
      )}
      {data && (
        <>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            {data.dayMYT} MYT
          </p>
          <div className="grid gap-2 sm:grid-cols-3">
            <div className="rounded-xl border border-border/70 p-3">
              <p className="text-[11px] text-muted-foreground">
                Articles published today · all authors
              </p>
              <p
                data-testid="article-pulse-published"
                className="mt-1 text-xl font-bold tabular-nums text-foreground"
              >
                {data.published.ok ? data.published.value : "Unavailable"}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Agent output is a subset, not inferred from this total.
              </p>
            </div>
            <div className="rounded-xl border border-border/70 p-3">
              <p className="text-[11px] text-muted-foreground">Agent run receipts today</p>
              {data.runs.ok ? (
                <>
                  <p
                    data-testid="article-pulse-runs"
                    className="mt-1 text-xl font-bold tabular-nums text-foreground"
                  >
                    {data.runs.value.truncated
                      ? `${data.runs.value.total}+`
                      : data.runs.value.total}
                  </p>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    {data.runs.value.completed} completed · {data.runs.value.failed} failed ·{" "}
                    {data.runs.value.skipped} skipped
                  </p>
                </>
              ) : (
                <p role="status" className="text-xs text-rose-200">
                  Ledger unavailable
                </p>
              )}
            </div>
            <div className="rounded-xl border border-border/70 p-3">
              <p className="text-[11px] text-muted-foreground">Search Console · last observed traffic</p>
              <p data-testid="article-pulse-gsc" className="mt-1 text-sm font-bold text-foreground">
                {!data.gsc.ok
                  ? "Unavailable"
                  : data.gsc.value
                    ? data.gsc.value.capturedFor
                    : "No observed traffic day"}
              </p>
              {data.gsc.ok && data.gsc.value && (
                <p className="mt-1 text-[11px] text-muted-foreground">
                  {data.gsc.value.clicks} clicks · {data.gsc.value.impressions} impressions
                  <span className="block">
                    Saved source: {data.gsc.value.source} · Google API confirmation not established
                    by this card
                  </span>
                  {data.gsc.value.newerZeroOnlyRows > 0 && (
                    <span className="block text-amber-200">
                      {data.gsc.value.newerZeroOnlyRows} newer zero-only snapshot(s) need finalization verification; not proof of zero visits.
                    </span>
                  )}
                </p>
              )}
            </div>
          </div>
          <div className="rounded-xl border border-emerald-400/15 bg-emerald-500/5 px-3 py-2 text-[11px] text-muted-foreground">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-medium text-foreground">
                24/7 Pipeline: GSC &amp; Topic Research → 2,000–3,000w GEO/AEO Writer (Lovable AI) → Quality &amp; Sitemap Gate
              </span>
              <span className="tabular-nums text-emerald-300">
                Next hourly tick: {nextHourlyAutopilotWindowMyt(data.checkedAt)}
              </span>
            </div>
          </div>
          <p className="text-[11px] leading-5 text-amber-100">
            Scheduler verification: not confirmed. Run receipts do not prove the next scheduled run
            or that Google indexed a page.
          </p>
          <p className="text-[11px] text-muted-foreground">
            Read at{" "}
            {new Date(data.checkedAt).toLocaleString("en-MY", { timeZone: "Asia/Kuala_Lumpur" })}{" "}
            MYT.
          </p>
        </>
      )}
      <a
        href="/admin/article-agent"
        className="inline-flex min-h-11 items-center text-xs font-semibold text-emerald-300 underline underline-offset-2"
      >
        Investigate agent runs, draft locks and SEO indexing
      </a>
    </section>
  );
}
