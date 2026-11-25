/** Admin read-only operations surface: autonomous articles with honest evidence. */
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getArticleAgentStatus } from "@/lib/article-agent-status.functions";
import {
  Activity,
  BookOpen,
  Clock3,
  RefreshCw,
  ShieldCheck,
  Image as ImageIcon,
  AlertTriangle,
} from "lucide-react";

export const Route = createFileRoute("/admin/article-agent")({
  component: ArticleAgentAdmin,
  head: () => ({
    meta: [
      { title: "AI Article Agent · ILWIR Admin" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
});

function ArticleAgentAdmin() {
  const read = useServerFn(getArticleAgentStatus);
  const query = useQuery({
    queryKey: ["admin-ai-article-agent-status"],
    queryFn: () => read(),
    staleTime: 30_000,
    refetchInterval: 90_000,
  });
  const data = query.data;
  const latestInspection = data?.indexObservations[0]?.inspected_at ?? null;
  const inspectedCount = data?.indexObservations.length ?? 0;
  const googlePassCount =
    data?.indexObservations.filter((item) => item.verdict === "PASS").length ?? 0;
  return (
    <main className="mx-auto max-w-5xl space-y-7 px-4 pb-24 pt-8 sm:px-7">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2">
          <p className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-emerald-300">
            <Activity className="h-4 w-4" aria-hidden /> Spec 036 / Autonomous publishing
          </p>
          <h1 className="font-display text-3xl font-bold tracking-tight text-pearl">
            AI Article Agent
          </h1>
          <p className="max-w-2xl text-sm leading-7 text-muted-foreground">
            Product stories are generated and published by an authenticated server cron when their
            source and quality checks pass. No per-article editor click is required. Failed checks
            leave an unpublished article and a diagnostic reason.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void query.refetch()}
          disabled={query.isFetching}
          aria-busy={query.isFetching}
          aria-label="Reload saved article publisher and Google inspection results"
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-emerald-400/30 px-4 text-sm font-semibold text-emerald-200 focus-visible:ring-2 focus-visible:ring-emerald-300"
        >
          <RefreshCw aria-hidden className={`h-4 w-4 ${query.isFetching ? "animate-spin" : ""}`} />
          {query.isFetching ? "Reading saved results…" : "Reload saved results"}
        </button>
      </header>

      <div
        className="rounded-xl border border-emerald-400/20 bg-emerald-400/5 p-4 text-xs leading-6 text-muted-foreground"
        aria-label="Monitoring refresh explanation"
      >
        <p>
          <strong className="text-pearl">Input:</strong> current private database records for the
          publisher, Search Console snapshots, URL inspections, hero jobs and draft locks.
        </p>
        <p>
          <strong className="text-pearl">Output:</strong> the latest saved statuses below. This
          dashboard re-reads them automatically every 90 seconds while open; the button fetches them
          immediately.
        </p>
        <p>
          <strong className="text-pearl">Not triggered:</strong> a fresh Google inspection, sitemap
          submission, page indexing request, article rewrite or publication. Those actions have
          separate scheduled and approval-gated workflows.
        </p>
        {data && (
          <p role="status" aria-live="polite" className="mt-2 text-emerald-200">
            Saved data checked{" "}
            {new Date(data.checkedAt).toLocaleString("en-MY", { timeZone: "Asia/Kuala_Lumpur" })}{" "}
            MYT. Last stored Google inspection:{" "}
            {latestInspection
              ? `${new Date(latestInspection).toLocaleString("en-MY", { timeZone: "Asia/Kuala_Lumpur" })} MYT`
              : "none yet"}
            .
          </p>
        )}
      </div>

      {query.isPending && (
        <p role="status" className="text-sm text-muted-foreground">
          Loading the private agent ledger…
        </p>
      )}
      {query.isError && (
        <p role="alert" className="rounded-xl border border-rose-500/30 p-4 text-sm text-rose-200">
          The agent status could not be loaded. No run or publication result can be confirmed.
        </p>
      )}

      {data && (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <section className="rounded-2xl border border-border bg-card/60 p-5">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Publisher
              </p>
              <p className="mt-3 text-lg font-bold text-pearl">Automatic when eligible</p>
              <p className="mt-2 text-xs leading-5 text-muted-foreground">
                The versioned policy targets ten distinct first publications per Malaysia day.
                Writing, independent review, publication and public verification have separate
                receipts and bounded allowances.
              </p>
            </section>
            <section className="rounded-2xl border border-border bg-card/60 p-5">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Database ledger
              </p>
              <p className="mt-3 text-lg font-bold text-pearl">
                {data.ledgerAvailable ? "Readable" : "Unavailable"}
              </p>
              <p className="mt-2 text-xs leading-5 text-muted-foreground">
                {data.ledgerError ??
                  "The cron schedule still requires independent verification on the deployed database."}
              </p>
            </section>
            <section className="rounded-2xl border border-border bg-card/60 p-5">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Search Console · last observed traffic
              </p>
              <p className="mt-3 text-lg font-bold text-pearl">
                {data.gsc?.captured_for ?? "Not available"}
              </p>
              <p className="mt-2 text-xs leading-5 text-muted-foreground">
                {data.gsc
                  ? `${data.gsc.clicks} clicks, ${data.gsc.impressions} impressions; Google indexing is not guaranteed.`
                  : "No observed traffic snapshot. A connected editor account does not prove Google data delivery."}
                {data.gscEvidence?.newerZeroOnlyRows > 0 && (
                  <span className="mt-1 block text-amber-200">
                    {data.gscEvidence.newerZeroOnlyRows} newer zero-only saved record(s) need
                    finalization review, not a claim of no search traffic.
                  </span>
                )}
              </p>
            </section>
          </div>

          <section
            className="space-y-3"
            aria-label="Daily first publication target and reconciliation"
          >
            <h2 className="font-display text-xl font-semibold text-pearl">
              Article Brain · ten first publications per MYT day
            </h2>
            {!data.publicationToday || !data.pipelinePolicy ? (
              <p
                role="alert"
                className="rounded-xl border border-amber-400/30 p-4 text-sm text-amber-200"
              >
                The versioned publication policy or daily receipts are unavailable. A scheduled or
                empty cron result cannot confirm the target.
              </p>
            ) : (
              <>
                <p className="text-sm leading-6 text-muted-foreground">
                  {data.publicationToday.day} · Asia/Kuala_Lumpur · target{" "}
                  {data.publicationToday.target} distinct product or guide articles first published
                  today. Republishing, metadata edits, historic rows with unknown first-publication
                  history and session stories do not add to this count.
                </p>
                {(!data.pipelineDatabaseEnabled || !data.pipelineRuntimeEnabled) && (
                  <p role="status" className="text-sm text-amber-200">
                    Pipeline activation is incomplete. Database policy and hosted runtime must both
                    be enabled before staged work can run.
                  </p>
                )}
                <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
                  {[
                    { label: "Generation calls started", value: data.publicationToday.attempted },
                    {
                      label: "Drafts generated or revised",
                      value: data.publicationToday.generated,
                    },
                    { label: "Quality rejected articles", value: data.publicationToday.rejected },
                    { label: "First publications", value: data.publicationToday.published },
                    { label: "Publicly verified", value: data.publicationToday.publiclyVerified },
                    { label: "Publication shortfall", value: data.publicationToday.shortfall },
                  ].map((metric) => (
                    <div
                      key={metric.label}
                      className="rounded-xl border border-border bg-card/60 p-4"
                    >
                      <p className="text-xs text-muted-foreground">{metric.label}</p>
                      <p className="mt-2 text-2xl font-bold tabular-nums text-pearl">
                        {metric.value}
                      </p>
                    </div>
                  ))}
                </div>
                <p className="text-xs leading-6 text-muted-foreground">
                  {data.publicationToday.verifiedBacklog} current reviewed drafts ready for
                  publication; {data.publicationToday.reviewableBacklog} current drafts awaiting
                  review. {data.publicationToday.generationRemaining} writing reservations and{" "}
                  {data.publicationToday.reviewRemaining} review reservations remain today.{" "}
                  Revisions use the same {data.pipelinePolicy.generationAttempts} writing allowance,
                  with at most {data.pipelinePolicy.revisionAttempts} revisions; hero generation has
                  its own {data.pipelinePolicy.heroAttempts} attempt allowance.
                </p>
                {data.publicationToday.alert !== "none" && (
                  <p
                    role="status"
                    className="rounded-xl border border-amber-400/30 p-4 text-sm leading-6 text-amber-200"
                  >
                    {data.publicationToday.shortfall} more first publications and{" "}
                    {data.publicationToday.publicVerificationShortfall} more verified public pages
                    are needed today. The optimistic maximum with current capacity is{" "}
                    {data.publicationToday.optimisticMaximumPublications} first publications,
                    leaving at least {data.publicationToday.unavoidablePublicationDeficit}{" "}
                    unattainable today under the present allowance. This assumes every remaining
                    review succeeds; source failures and revisions can reduce it. Failed quality or
                    source checks remain blockers; they do not lower the publication standard.
                  </p>
                )}
                <p className="text-xs leading-6 text-muted-foreground">
                  Public verification checks the canonical page, title, description, Article schema,
                  hero reference and article sitemap. Provider token usage is saved when returned; a
                  monetary spend total is unavailable. Paid, failed and uncertain attempts consume
                  their reservation. Policy {data.pipelinePolicy.version}. Today remains an
                  incomplete observation window. Acceptance also requires the policy to have
                  remained active for a complete MYT day.
                </p>
                {data.pipelineLatest && (
                  <p className="text-xs leading-6 text-muted-foreground">
                    Latest worker result:{" "}
                    {Object.entries(data.pipelineLatest)
                      .map(([key, value]) => `${key}: ${value.replaceAll("_", " ")}`)
                      .join(" · ")}
                    .
                    {data.pipelineLastFinishedAt &&
                      ` Recorded ${new Date(data.pipelineLastFinishedAt).toLocaleString("en-MY", { timeZone: "Asia/Kuala_Lumpur" })} MYT.`}
                  </p>
                )}
                <p className="text-sm leading-6 text-muted-foreground">
                  {data.publicationYesterday
                    ? `${data.publicationYesterday.day} completed MYT day: ${data.publicationYesterday.published}/${data.publicationYesterday.target} first publications; ${data.publicationYesterday.publiclyVerified} publicly verified. ${data.publicationYesterday.accepted ? "Daily target verified." : !data.publicationYesterday.fullDayObserved ? "A full day of active policy has not been observed." : `Target not verified; public verification shortfall ${data.publicationYesterday.publicVerificationShortfall}.`}`
                    : "The previous complete MYT day has no available reconciliation; acceptance remains unverified."}
                </p>
              </>
            )}
          </section>

          <section
            className="space-y-3"
            aria-label="Periodic runtime reviews and shortfall notices"
          >
            <h2 className="font-display text-xl font-semibold text-pearl">
              Research and administrator notices
            </h2>
            <p className="text-sm text-muted-foreground">
              Daily technical evidence, weekly keyword and decay reviews, and monthly strategy use
              the existing worker. Search Console reports measured top rows; missing rows and
              organic revenue without verified attribution remain unavailable.
            </p>
            {!data.runtimeObservationsAvailable ? (
              <p role="status">Runtime review receipts are unavailable.</p>
            ) : data.runtimeObservations.length === 0 ? (
              <p>No completed runtime review is recorded.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {data.runtimeObservations.map((row) => (
                  <li key={row.key}>
                    {row.kind} · {row.period} ·{" "}
                    {row.inventoryComplete
                      ? "complete published article inventory"
                      : "incomplete published article inventory"}{" "}
                    · {row.clusters} observed keyword candidates · organic revenue{" "}
                    {row.organicRevenueState}.
                  </li>
                ))}
              </ul>
            )}
            {!data.shortfallAlertsAvailable ? (
              <p role="status">Daily administrator notice receipts are unavailable.</p>
            ) : data.shortfallAlerts.length === 0 ? (
              <p>No shortfall notice attempt is recorded.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {data.shortfallAlerts.map((row, index) => (
                  <li key={`${row.run_day}-${index}`}>
                    {row.run_day} MYT · {row.state.replaceAll("_", " ")}. Provider acceptance does
                    not establish delivery.
                  </li>
                ))}
              </ul>
            )}
          </section>

          {!data.pipelineRuntimeEnabled && (
            <section className="space-y-3" aria-label="Today's editorial publication receipts">
              <h2 className="font-display text-xl font-semibold text-pearl">
                Hub attempt ledger · Malaysia date
              </h2>
              {!data.hubDayLedgerAvailable || !data.hubToday ? (
                <p
                  role="alert"
                  className="rounded-xl border border-amber-400/30 p-4 text-sm text-amber-200"
                >
                  Today's Article Brain receipts are unavailable or incomplete. Cron scheduling does
                  not prove publication.
                </p>
              ) : (
                <>
                  <p className="text-sm text-muted-foreground">
                    {data.hubToday.day} · {data.hubToday.reserved} of {data.hubToday.attemptBudget}{" "}
                    daily generation slots reserved. These are paid-attempt protections, not a
                    promise to publish the same number of pages.
                  </p>
                  <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                    {[
                      { label: "Verified published", value: data.hubToday.published },
                      { label: "Failed attempts", value: data.hubToday.failed },
                      { label: "Quality skips", value: data.hubToday.qualitySkipped },
                      { label: "Remaining slots", value: data.hubToday.remainingSlots },
                    ].map((metric) => (
                      <div
                        key={metric.label}
                        className="rounded-xl border border-border bg-card/60 p-4"
                      >
                        <p className="text-xs text-muted-foreground">{metric.label}</p>
                        <p className="mt-2 text-2xl font-bold tabular-nums text-pearl">
                          {metric.value}
                        </p>
                      </div>
                    ))}
                  </div>
                  {(data.hubToday.inFlight > 0 || data.hubToday.unresolvedCompleted > 0) && (
                    <p role="status" className="text-xs text-amber-200">
                      {data.hubToday.inFlight} unfinished claim(s);{" "}
                      {data.hubToday.unresolvedCompleted} completed record(s) without a confirmed
                      publication receipt. Neither is counted as published.
                    </p>
                  )}
                  <p className="text-xs leading-6 text-muted-foreground">{data.hubToday.caveat}</p>
                </>
              )}
            </section>
          )}

          <section className="space-y-4" aria-label="Published article SEO AEO GEO evidence">
            <h2 className="font-display text-xl font-semibold text-pearl">
              Article SEO / AEO / GEO evidence
            </h2>
            <p className="text-sm leading-6 text-muted-foreground">
              This is the complete current published, sitemap-eligible article inventory, matched
              only to SAVED Google URL Inspection observations. It is deliberately separate from the
              mixed-site inspection sample below. Search indexing does not prove that ChatGPT,
              Gemini or Google AI features cited an article.
            </p>
            {!data.editorialCoverageAvailable || !data.editorialIndexEvidence ? (
              <p
                role="alert"
                className="rounded-xl border border-amber-400/30 p-4 text-sm text-amber-200"
              >
                Article-index reconciliation unavailable: a database query failed or returned only
                part of its expected inventory. No indexing success or failure is inferred.
              </p>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                  {[
                    { label: "Eligible articles", value: data.editorialIndexEvidence.eligible },
                    {
                      label: "Google-confirmed",
                      value: data.editorialIndexEvidence.indexedObserved,
                    },
                    { label: "Not confirmed", value: data.editorialIndexEvidence.notConfirmed },
                    { label: "Not inspected", value: data.editorialIndexEvidence.notInspected },
                  ].map((metric) => (
                    <div
                      key={metric.label}
                      className="rounded-xl border border-border bg-card/60 p-4"
                    >
                      <p className="text-xs text-muted-foreground">{metric.label}</p>
                      <p className="mt-2 text-2xl font-bold tabular-nums text-pearl">
                        {metric.value}
                      </p>
                    </div>
                  ))}
                </div>
                <p className="text-xs leading-6 text-muted-foreground">
                  {data.editorialIndexEvidence.published} published CMS articles;{" "}
                  {data.editorialIndexEvidence.intentionallyExcluded} currently excluded from the
                  article sitemap. {data.editorialIndexEvidence.inspected} of{" "}
                  {data.editorialIndexEvidence.eligible} eligible URLs have inspection observations;{" "}
                  {data.editorialIndexEvidence.staleInspections} saved observations are due for
                  rechecking. No additional Google inspection was requested by viewing this page.
                </p>
                <div className="space-y-2">
                  <h3 className="text-sm font-semibold text-pearl">
                    First investigation candidates
                  </h3>
                  {data.editorialIndexEvidence.candidates
                    .filter((item) => item.state !== "indexed")
                    .map((item) => (
                      <div
                        key={item.url}
                        className="rounded-lg border border-border bg-card/40 p-3"
                      >
                        <a
                          href={item.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="break-all text-xs font-semibold text-emerald-300 underline underline-offset-2"
                        >
                          {item.url.replace("https://ilwirsports.app", "")}
                        </a>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {item.coverage ?? "Not yet inspected"} · Recommended diagnostic:{" "}
                          {item.recovery.replaceAll("_", " ")}
                          {item.inspectedAt
                            ? ` · Checked ${new Date(item.inspectedAt).toLocaleDateString("en-MY", { timeZone: "Asia/Kuala_Lumpur" })}`
                            : ""}
                        </p>
                      </div>
                    ))}
                </div>
                <p className="text-xs leading-6 text-muted-foreground">
                  {data.editorialIndexEvidence.disclaimer} AEO/GEO citation coverage remains
                  unmeasured without independently observed AI-answer results.
                </p>
              </>
            )}
          </section>

          <section className="space-y-3" aria-label="Google Search index monitoring">
            <h2 className="flex items-center gap-2 font-display text-xl font-semibold">
              <BookOpen className="h-5 w-5 text-gold" aria-hidden />
              Google URL indexing observations
            </h2>
            <p className="text-sm leading-6 text-muted-foreground">
              The scheduled daily monitor samples up to eight public canonical sitemap URLs across
              the eight families: pages, clubs, sessions, guides, CMS articles, sports, products and
              venues. It rotates the bounded sample; older observations may reflect the previous
              blog-only run. It excludes private/auth/admin pages and QA session probes. A sitemap
              entry is a discovery candidate, not proof of indexing or ranking, and Google can
              exclude a page after inspection. This monitor never calls the restricted Google
              Indexing API for ordinary site pages. Even a reported Google PASS is not a ranking
              guarantee.
            </p>
            {!data.indexMonitorAvailable ? (
              <p
                role="alert"
                className="rounded-xl border border-amber-400/30 bg-amber-400/5 p-4 text-sm text-amber-100"
              >
                URL inspection history unavailable. Check the private migration, Google connector,
                cron job and provider response; no indexed results are assumed.
              </p>
            ) : data.indexObservations.length === 0 ? (
              <p className="rounded-xl border border-border bg-card/50 p-4 text-sm text-muted-foreground">
                No Google URL Inspection observations recorded yet. The next authorized daily run
                must complete before this dashboard can report indexed pages.
              </p>
            ) : (
              <div className="space-y-2">
                <p className="text-xs text-muted-foreground">
                  Latest saved inspection observations: {inspectedCount} URLs, including{" "}
                  {googlePassCount} Google-reported PASS and {inspectedCount - googlePassCount} not
                  confirmed. This is the recently observed sample, not all eligible URLs or all
                  indexed pages on the site. Unknown, neutral and failed verdicts remain in the
                  investigation queue; inspection alone does not submit or index a URL.
                </p>
                {data.indexObservations.map((item) => (
                  <div key={item.url} className="rounded-xl border border-border bg-card/50 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-w-0 break-all text-sm font-semibold text-emerald-300 underline underline-offset-2"
                      >
                        {item.url.replace("https://ilwirsports.app", "")}
                      </a>
                      <span
                        className={`rounded-full border px-2 py-1 text-xs font-semibold ${
                          item.verdict === "PASS"
                            ? "border-emerald-400/40 text-emerald-300"
                            : "border-amber-400/40 text-amber-200"
                        }`}
                      >
                        {item.verdict === "PASS"
                          ? "Google reports PASS"
                          : `Not confirmed: ${item.verdict}`}
                      </span>
                    </div>
                    <p className="mt-2 text-xs leading-5 text-muted-foreground">
                      {item.coverage_state ?? "No coverage explanation returned"} · Inspected{" "}
                      {new Date(item.inspected_at).toLocaleString("en-MY", {
                        timeZone: "Asia/Kuala_Lumpur",
                      })}{" "}
                      MYT
                    </p>
                    {item.google_canonical &&
                      item.user_canonical &&
                      item.google_canonical !== item.user_canonical && (
                        <p role="status" className="mt-2 break-all text-xs text-amber-200">
                          Canonical mismatch — Google: {item.google_canonical}
                        </p>
                      )}
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="space-y-3">
            <h2 className="flex items-center gap-2 font-display text-xl font-semibold">
              <AlertTriangle className="h-5 w-5 text-gold" aria-hidden /> Authored drafts outside
              autopilot
            </h2>
            <p className="text-sm leading-6 text-muted-foreground">
              Old product-linked drafts are eligible for unattended, source-backed correction in the
              same article record. The agent first saves an original private revision, then checks
              facts and readiness before publishing. An explicit editor lock prevents takeover.
              Filled SEO fields alone never prove content is accurate.
            </p>
            {!data.manualDraftMonitoringAvailable && (
              <p
                role="alert"
                className="rounded-xl border border-rose-500/30 p-4 text-sm text-rose-200"
              >
                Authored-draft diagnostics are unavailable.
              </p>
            )}
            {data.manualDraftMonitoringAvailable && data.manualDrafts.length === 0 && (
              <p className="rounded-xl border border-border p-4 text-sm text-muted-foreground">
                No non-agent product drafts detected in the inspected window.
              </p>
            )}
            {data.manualDrafts.map((draft) => (
              <div
                key={draft.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-400/20 bg-card/50 p-4"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-pearl">{draft.title}</p>
                  <p className="mt-1 text-xs leading-6 text-amber-200">{draft.reason}</p>
                </div>
                <Link
                  to="/admin/articles/$id"
                  params={{ id: draft.id }}
                  className="inline-flex min-h-11 items-center rounded-lg border border-amber-400/30 px-4 text-sm text-amber-200"
                >
                  Inspect facts
                </Link>
              </div>
            ))}
          </section>

          <section className="space-y-3">
            <h2 className="flex items-center gap-2 font-display text-xl font-semibold">
              <ImageIcon className="h-5 w-5 text-gold" aria-hidden /> Automatic article hero
              monitoring
            </h2>
            <p className="text-xs leading-6 text-muted-foreground">
              Actual persisted image jobs, source-photo repairs and failed attempts. The scheduled
              publisher automatically attaches verified catalog images and retries supported
              editorial illustrations within its daily AI budget. Failures are not hidden or treated
              as published images.
            </p>
            {!data.heroMonitoringAvailable && (
              <p
                role="alert"
                className="rounded-xl border border-rose-500/30 bg-rose-500/5 p-4 text-sm text-rose-200"
              >
                Hero job monitoring is unavailable. Verify database and app permissions; no
                successful jobs are implied.
              </p>
            )}
            {data.heroMonitoringAvailable && !data.heroJobs.length && (
              <p className="rounded-xl border border-border p-4 text-sm text-muted-foreground">
                No completed, failed or processing hero jobs yet.
              </p>
            )}
            {data.heroJobs.map((job) => (
              <div
                key={job.id}
                className={`rounded-xl border p-4 ${job.status === "failed" ? "border-rose-500/40 bg-rose-500/5" : "border-border bg-card/50"}`}
              >
                <div className="flex flex-wrap items-center gap-2">
                  {job.status === "failed" && (
                    <AlertTriangle aria-hidden className="h-4 w-4 text-rose-300" />
                  )}
                  <span className="font-semibold text-pearl">{job.title}</span>
                  <span className="rounded-full bg-white/10 px-2 py-1 text-xs text-mist">
                    {job.status}
                  </span>
                  {job.source && (
                    <span className="text-xs text-emerald-300">
                      {job.source.replaceAll("_", " ")}
                    </span>
                  )}
                </div>
                <p className="mt-2 text-xs text-muted-foreground">
                  {job.startedAt
                    ? new Date(job.startedAt).toLocaleString("en-MY", {
                        timeZone: "Asia/Kuala_Lumpur",
                      })
                    : "No previous attempt"}{" "}
                  MYT
                  {" · "}AI attempts: {job.attempts}
                  {" · "}Hero: {job.hasHero ? "present" : "missing"}
                </p>
                {job.error && (
                  <p role="alert" className="mt-2 break-words text-xs leading-6 text-rose-200">
                    {job.error}
                  </p>
                )}
                <div className="mt-3 flex flex-wrap gap-4">
                  <Link
                    to="/admin/articles/$id"
                    params={{ id: job.id }}
                    className="text-sm text-emerald-300 underline"
                  >
                    Inspect article and job
                  </Link>
                </div>
              </div>
            ))}
          </section>

          <section className="space-y-3">
            <h2 className="flex items-center gap-2 font-display text-xl font-semibold">
              <Clock3 className="h-5 w-5 text-gold" aria-hidden /> Recent agent runs
            </h2>
            <p className="text-xs text-muted-foreground">
              Agent schedule: minute 17 of every hour, Asia/Kuala_Lumpur publication-day ledger.
              Listed runs are actual database receipts, not simulated tasks.
            </p>
            {!data.runs.length ? (
              <p className="rounded-xl border border-border p-4 text-sm text-muted-foreground">
                No recorded agent run. New code or scheduler configuration may not yet be deployed.
              </p>
            ) : (
              <div className="space-y-2">
                {data.runs.map((run) => (
                  <div key={run.id} className="rounded-xl border border-border/80 bg-card/50 p-4">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                      <span className="font-semibold text-pearl">{run.kind}</span>
                      <span className="rounded-full bg-white/10 px-2 py-1 text-xs text-mist">
                        {run.status}
                      </span>
                      <time className="text-xs text-muted-foreground" dateTime={run.claimed_at}>
                        {new Date(run.claimed_at).toLocaleString("en-MY", {
                          timeZone: "Asia/Kuala_Lumpur",
                        })}{" "}
                        MYT
                      </time>
                    </div>
                    {run.detail && (
                      <p className="mt-2 break-words text-xs leading-6 text-muted-foreground">
                        {run.detail}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="space-y-3">
            <h2 className="flex items-center gap-2 font-display text-xl font-semibold">
              <BookOpen className="h-5 w-5 text-gold" aria-hidden /> Agent-managed articles
            </h2>
            {!data.articles.length && (
              <p className="text-sm text-muted-foreground">
                No recorded product articles owned by this agent.
              </p>
            )}
            {data.articles.map((article) => (
              <div
                key={article.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border p-4"
              >
                <div>
                  <p className="font-semibold text-pearl">{article.title}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Status: {article.status} · Agent:{" "}
                    {article.autopilot_status ?? "not yet evaluated"} · Product:{" "}
                    {article.sourceLinked ? "linked" : "missing link"}
                  </p>
                </div>
                <Link
                  to="/admin/articles/$id"
                  params={{ id: article.id }}
                  className="inline-flex min-h-11 items-center rounded-lg border border-emerald-400/30 px-4 text-sm text-emerald-200"
                >
                  Inspect article
                </Link>
              </div>
            ))}
          </section>
          <section className="space-y-3">
            <h2 className="flex items-center gap-2 font-display text-xl font-semibold">
              <BookOpen className="h-5 w-5 text-gold" aria-hidden /> Editorial planning memory
            </h2>
            <p className="text-sm leading-6 text-muted-foreground">
              Actual source-backed topic observations, decisions and next checks. The agent
              remembers what it published, deferred or researched across runs. This is not
              fabricated search traffic and does not change any author's private drafts.
            </p>
            {!data.memoryAvailable && (
              <p
                role="alert"
                className="rounded-xl border border-rose-500/30 p-4 text-sm text-rose-200"
              >
                Private planning memory is unavailable. The migration or database permissions need
                checking.
              </p>
            )}
            {data.memoryAvailable && data.memory.length === 0 && (
              <p className="rounded-xl border border-border p-4 text-sm text-muted-foreground">
                No persistent topic observations yet. The next authenticated publishing tick will
                populate this ledger.
              </p>
            )}
            {data.memory.map((item) => (
              <article
                key={item.topic_key}
                className="rounded-xl border border-border bg-card/50 p-4"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-pearl">{item.kind}</span>
                  <span className="rounded-full bg-white/10 px-2 py-1 text-xs text-mist">
                    {item.state}
                  </span>
                  <time className="text-xs text-muted-foreground" dateTime={item.checked_at}>
                    {new Date(item.checked_at).toLocaleString("en-MY", {
                      timeZone: "Asia/Kuala_Lumpur",
                    })}{" "}
                    MYT
                  </time>
                </div>
                <p className="mt-2 text-sm text-mist">{item.last_action.replaceAll("_", " ")}</p>
                {item.last_reason && (
                  <p className="mt-1 text-xs text-muted-foreground">{item.last_reason}</p>
                )}
                {Array.isArray(item.keywords) && item.keywords.length > 0 && (
                  <p className="mt-1 text-xs text-emerald-200">
                    Research terms: {item.keywords.join(", ")}
                  </p>
                )}
                {item.canonical_url && (
                  <a
                    href={item.canonical_url}
                    className="mt-2 inline-flex min-h-11 items-center text-sm text-emerald-200 underline"
                  >
                    Read public story
                  </a>
                )}
              </article>
            ))}
          </section>

          <section className="space-y-3">
            <h2 className="flex items-center gap-2 font-display text-xl font-semibold">
              <Clock3 className="h-5 w-5 text-gold" aria-hidden /> Weekly admin reports
            </h2>
            <p className="text-xs leading-6 text-muted-foreground">
              Automatically compiled from last week's actual agent receipts, published public
              articles, keywords and Search Console snapshots. Only confirmed administrator accounts
              receive the operational email. “Sent” means accepted by the email provider, not
              delivered or read.
            </p>
            {!data.weeklyReportsAvailable && (
              <p
                role="alert"
                className="rounded-xl border border-rose-500/30 p-4 text-sm text-rose-200"
              >
                Weekly email receipts are unavailable. The private migration or email setup needs
                attention.
              </p>
            )}
            {data.weeklyReportsAvailable && data.weeklyReports.length === 0 && (
              <p className="rounded-xl border border-border p-4 text-sm text-muted-foreground">
                No weekly reports sent yet. The first eligible run occurs after 9 AM MYT on Monday.
              </p>
            )}
            {data.weeklyReports.map((item) => (
              <div key={item.id} className="rounded-xl border border-border bg-card/50 p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-pearl">Week of {item.week_start}</span>
                  <span className="rounded-full bg-white/10 px-2 py-1 text-xs text-mist">
                    {item.status}
                  </span>
                  <span className="text-xs text-muted-foreground">Attempts: {item.attempts}</span>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {item.sent_at
                    ? `Provider accepted: ${new Date(item.sent_at).toLocaleString("en-MY", { timeZone: "Asia/Kuala_Lumpur" })} MYT`
                    : (item.detail ?? "Not yet confirmed by provider")}
                </p>
              </div>
            ))}
          </section>

          <p className="inline-flex items-center gap-2 text-xs text-muted-foreground">
            <ShieldCheck className="h-4 w-4 text-emerald-300" aria-hidden />
            Private agent data is restricted to authorized admins; review and payment information
            are not included.
          </p>
        </>
      )}
    </main>
  );
}
