/**
 * Admin · Join Funnel — REAL session lifecycle.
 *
 * Source of truth: `session_participants` + `participant_payments`.
 * Unique journey key = (user_id, session_id). Repeated taps cannot inflate.
 * QR / chat / XP are supporting diagnostics, NEVER canonical funnel stages.
 * `attendance_audit_log` writes the row we read as `attended_at`.
 *
 * Reads go through `getAdminJoinFunnelTruth`, a role-checked server fn using
 * the admin client — the browser cannot read cross-user rows because RLS on
 * these tables (correctly) scopes to hosts/self.
 */
import { createFileRoute } from "@tanstack/react-router";
import { AdminTabGuide } from "@/components/admin/AdminTabGuide";
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getAdminJoinFunnelTruth, logAdminUnauthorizedAttempt } from "@/lib/admin-truth.functions";
import { Loader2, ArrowDown, TrendingDown, Users, RefreshCw, Download } from "lucide-react";
import { isAdminDenied } from "@/components/admin/AdminAccessDeniedNotice";
import { confirmAdminExport, downloadCSV } from "@/lib/admin-export";

export const Route = createFileRoute("/admin/funnel")({
  head: () => ({
    meta: [{ title: "Join funnel · Admin" }, { name: "robots", content: "noindex,nofollow" }],
  }),
  component: FunnelPage,
});

const RANGES = [
  { key: "24h", label: "24h", days: 1 },
  { key: "7d", label: "7d", days: 7 },
  { key: "30d", label: "30d", days: 30 },
  { key: "all", label: "All", days: null as number | null },
] as const;

type RangeKey = (typeof RANGES)[number]["key"];

type StageKey =
  | "participant_record"
  | "on_roster_or_waitlist"
  | "payment_not_started"
  | "payment_pending"
  | "payment_approved"
  | "payment_rejected"
  | "attended";

type StageDef = { key: StageKey; label: string; sub: string };

// Exhaustive: adding/removing a StageKey without updating STAGES fails to compile.
const STAGES = [
  {
    key: "participant_record",
    label: "Participant record created",
    sub: "session_participants persisted row (real journey, not a browser tap)",
  },
  {
    key: "on_roster_or_waitlist",
    label: "On roster / waitlist",
    sub: "status ∈ joined · waitlist · attended",
  },
  {
    key: "payment_not_started",
    label: "Paid — payment not started",
    sub: "paid session, no participant_payments row (checkout friction)",
  },
  {
    key: "payment_pending",
    label: "Payment pending",
    sub: "status ∈ pending · reupload_requested (review/provider delay)",
  },
  {
    key: "payment_approved",
    label: "Payment approved",
    sub: "participant_payments.status = approved",
  },
  {
    key: "payment_rejected",
    label: "Payment rejected",
    sub: "participant_payments.status = rejected",
  },
  {
    key: "attended",
    label: "Attendance confirmed",
    sub: "session_participants.attended_at (QR / manual check-in)",
  },
] as const satisfies ReadonlyArray<StageDef>;

type StageCounts = Record<StageKey, number>;

function FunnelPage() {
  const [range, setRange] = useState<RangeKey>("7d");
  const { from, to } = useMemo(() => {
    const cfg = RANGES.find((r) => r.key === range)!;
    if (cfg.days == null) return { from: null as string | null, to: null as string | null };
    const to = new Date();
    const from = new Date(Date.now() - cfg.days * 86_400_000);
    return { from: from.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10) };
  }, [range]);

  const fn = useServerFn(getAdminJoinFunnelTruth);
  const logDenial = useServerFn(logAdminUnauthorizedAttempt);
  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ["admin-join-funnel-truth", from, to],
    queryFn: () => fn({ data: { from, to } }),
    staleTime: 30_000,
    retry: false,
  });
  useEffect(() => {
    if (error && isAdminDenied(error)) {
      logDenial({
        data: {
          surface: "join_funnel_truth",
          action: "unauthorized_page_view",
          metadata: { from, to },
        },
      }).catch(() => {});
    }
  }, [error, from, to, logDenial]);

  const cols: { title: string; tone: "emerald" | "cyan" | "gold"; counts: StageCounts }[] = data
    ? [
        {
          title: "All",
          tone: "emerald",
          counts: {
            participant_record: data.all.participant_record,
            on_roster_or_waitlist: data.all.on_roster_or_waitlist,
            payment_not_started: data.paid.payment_not_started,
            payment_pending: data.paid.payment_pending,
            payment_approved: data.paid.payment_approved,
            payment_rejected: data.paid.payment_rejected,
            attended: data.all.attended,
          },
        },
        {
          title: "Free flow",
          tone: "cyan",
          counts: {
            participant_record: data.free.participant_record,
            on_roster_or_waitlist: data.free.on_roster_or_waitlist,
            payment_not_started: 0,
            payment_pending: 0,
            payment_approved: 0,
            payment_rejected: 0,
            attended: data.free.attended,
          },
        },
        {
          title: "Paid flow",
          tone: "gold",
          counts: {
            participant_record: data.paid.participant_record,
            on_roster_or_waitlist: data.paid.on_roster_or_waitlist,
            payment_not_started: data.paid.payment_not_started,
            payment_pending: data.paid.payment_pending,
            payment_approved: data.paid.payment_approved,
            payment_rejected: data.paid.payment_rejected,
            attended: data.paid.attended,
          },
        },
      ]
    : [];

  return (
    <div className="space-y-4 p-4 md:p-6">
      <AdminTabGuide
        title="Join Funnel — REAL session-joining lifecycle (NOT sign-up)"
        storageKey="funnel-truth-v3"
        summary="This page tracks session-JOINING (roster → payment → attendance) keyed on (user, session) from session_participants — a persisted record, NOT a browser tap. It is a different funnel from the sign-up onboarding wizard on /admin/analytics — never confuse the two. Free vs Paid is set by the session's actual fee, never by the presence of a payment row."
        bullets={[
          "Paid, payment not started ↑ → checkout / receipt / payment-choice friction.",
          "Payment pending ↑ → review queue or provider delay (pending + reupload_requested).",
          "Payment rejected ↑ → failed receipt / payment resolution flow.",
          "Attendance = session_participants.attended_at (QR / manual check-in). attendance_audit_log corroborates.",
          "Zero attendance in range = no server-confirmed check-ins recorded — NOT proof players dropped off.",
          "Browser join taps are advisory telemetry only; they never drive stage counts.",
        ]}
      />
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-muted-foreground">
            Session lifecycle · unique (user, session) journeys
          </p>
          <h1 className="font-display text-2xl font-bold text-foreground">Join Funnel</h1>
          {data && (
            <p className="mt-1 text-[11px] text-muted-foreground">
              {data.totals.unique_journeys.toLocaleString()} unique journeys ·{" "}
              {data.totals.raw_participant_rows.toLocaleString()} raw participant rows in range
              {data.generated_at
                ? ` · updated ${new Date(data.generated_at).toLocaleTimeString()}`
                : ""}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-border bg-card p-1">
            {RANGES.map((r) => (
              <button
                key={r.key}
                onClick={() => setRange(r.key)}
                className={`min-h-11 rounded-md px-3 py-1 text-xs font-semibold transition ${
                  range === r.key
                    ? "bg-emerald-500/20 text-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>
          <button
            onClick={() => refetch()}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-emerald-300/20 bg-emerald-300/10 px-3 py-1.5 text-[12px] font-medium text-foreground hover:bg-emerald-300/20"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} /> Refresh
          </button>
          <button
            onClick={() => {
              if (!data) return;
              const rows: (string | number)[][] = [
                ["Flow", "Stage", "Count"],
                ...cols.flatMap((c) =>
                  STAGES.filter((s) =>
                    c.title !== "Free flow" || !s.key.startsWith("payment_"),
                  ).map((s) => [c.title, s.label, c.counts[s.key] ?? 0]),
                ),
              ];
              if (
                !confirmAdminExport({
                  label: "Join Funnel CSV",
                  rowCount: rows.length - 1,
                  from,
                  to,
                  filters: { Range: range },
                })
              )
                return;
              downloadCSV(
                `join-funnel-${range}-${new Date().toISOString().slice(0, 10)}.csv`,
                rows,
              );
            }}
            disabled={!data}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-emerald-300/20 bg-emerald-300/10 px-3 py-1.5 text-[12px] font-medium text-foreground hover:bg-emerald-300/20 disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" /> Export CSV
          </button>
        </div>
      </header>

      {error && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-200">
          {isAdminDenied(error) ? (
            <div>
              <p className="font-semibold text-foreground">Access denied. An admin role is required to view join funnel analytics.</p>
              <p className="mt-1 text-rose-100/80">Ask an administrator to grant access, then reload.</p>
            </div>
          ) : (
            <>
              <span>Join funnel data is temporarily unavailable. Try again.</span>
              <button
                type="button"
                onClick={() => refetch()}
                className="min-h-11 rounded-lg border border-rose-300/30 px-4 font-semibold text-foreground hover:bg-rose-300/10"
              >
                Retry
              </button>
            </>
          )}
        </div>
      )}

      {!isLoading && !error && data?.totals.unique_journeys === 0 && (
        <p role="status" className="rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground">
          No join records in this period.
        </p>
      )}

      {isLoading ? (
        <div className="flex h-64 items-center justify-center">
          <Loader2 className="h-5 w-5 animate-spin text-emerald-300/60" />
        </div>
      ) : error ? null : data ? (
        <section className="space-y-3">
          <p className="rounded-lg border border-border/70 bg-emerald-950/20 p-3 text-xs leading-relaxed text-muted-foreground" data-testid="join-funnel-state-explanation">
            Roster entry and payment outcomes are different kinds of measurements. Payment not started, pending,
            approved and rejected are <strong>alternative current states</strong> for paid journeys, not consecutive
            steps. Attendance is a separate outcome, and zero attendance does not mean a failed join.
          </p>
          <div className="grid gap-4 lg:grid-cols-3">
            {cols.map((c) => (
              <FunnelColumn
                key={c.title}
                title={c.title}
                tone={c.tone}
                counts={c.counts}
                icon={c.title === "All" ? <Users className="h-4 w-4" /> : undefined}
              />
            ))}
          </div>
        </section>
      ) : (
        <p role="status" className="rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground">
          No join records in this period.
        </p>
      )}

      {data && (
        <section className="rounded-xl border border-border bg-card p-3 text-[11px] text-muted-foreground">
          <p className="mb-1 font-semibold uppercase tracking-[0.18em] text-muted-foreground">
            Supporting diagnostics (advisory, not funnel stages)
          </p>
          <ul className="space-y-0.5">
            <li>
              Observed browser join taps in range:{" "}
              <span className="tabular-nums text-foreground">
                {data.supporting.browser_join_taps === null
                  ? "Unavailable"
                  : data.supporting.browser_join_taps.toLocaleString()}
              </span>
            </li>
            <li>
              attendance_audit_log server-confirmed check-ins:{" "}
              <span className="tabular-nums text-foreground">
                {data.supporting.attendance_audit_checkins === null
                  ? "Unavailable"
                  : data.supporting.attendance_audit_checkins.toLocaleString()}
              </span>
            </li>
            {data.all.attended === 0 && (
              <li className="text-amber-200/80">
                No server-confirmed check-ins recorded in this range.
              </li>
            )}
          </ul>
          <p className="mt-1 text-[10px] text-muted-foreground">{data.supporting.note}</p>
        </section>
      )}
    </div>
  );
}

function FunnelColumn({
  title,
  tone,
  counts,
  icon,
}: {
  title: string;
  tone: "emerald" | "cyan" | "gold";
  counts: StageCounts;
  icon?: React.ReactNode;
}) {
  const top = counts[STAGES[0].key] || 0;
  const accent =
    tone === "emerald"
      ? "from-emerald-500/30 to-emerald-500/5 text-muted-foreground border-emerald-400/20"
      : tone === "cyan"
        ? "from-cyan-500/30 to-cyan-500/5 text-cyan-200 border-cyan-400/20"
        : "from-amber-500/30 to-amber-500/5 text-amber-200 border-amber-400/20";

  return (
    <div className="rounded-2xl border border-border bg-card p-4">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          {icon}
          <h2 className="font-display text-sm font-bold uppercase tracking-[0.2em] text-foreground">
            {title}
          </h2>
        </div>
        <span className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
          n = {top}
        </span>
      </div>
      <div className="space-y-2">
        {STAGES.map((s, i) => {
          const value = counts[s.key] || 0;
          const pctOfTop = top > 0 ? (value / top) * 100 : 0;
          const prev = i > 0 ? counts[STAGES[i - 1].key] || 0 : value;
          const drop = i > 0 && prev > 0 ? ((prev - value) / prev) * 100 : 0;
          const isPaymentRowForFree =
            title === "Free flow" &&
            (s.key === "payment_not_started" ||
              s.key === "payment_pending" ||
              s.key === "payment_approved" ||
              s.key === "payment_rejected");
          if (isPaymentRowForFree) return null;
          // Only participant -> roster is a true sequential transition. Payment
          // statuses partition paid participants, while attendance is an outcome.
          // Treating these as ordered funnel steps produced impossible "drop"
          // figures when pending was larger than not-started (e.g. 6 > 2).
          const showSequentialDrop = s.key === "on_roster_or_waitlist";
          return (
            <div key={s.key}>
              {showSequentialDrop && (
                <div className="ml-4 flex items-center gap-1 py-0.5 text-[10px] text-rose-300/70">
                  <ArrowDown className="h-3 w-3" />
                  {drop > 0 ? (
                    <span className="inline-flex items-center gap-1">
                      <TrendingDown className="h-3 w-3" />
                      {drop.toFixed(1)}% drop ({prev - value})
                    </span>
                  ) : (
                    <span className="text-emerald-300/60">no drop</span>
                  )}
                </div>
              )}
              <div
                className={`relative overflow-hidden rounded-lg border bg-gradient-to-r ${accent} p-3 ${isPaymentRowForFree ? "opacity-40" : ""}`}
              >
                <div
                  className="absolute inset-y-0 left-0 bg-white/5"
                  style={{ width: `${pctOfTop}%` }}
                  aria-hidden
                />
                <div className="relative flex items-center justify-between">
                  <div>
                    <p className="text-xs font-semibold">
                      {s.label}
                    </p>
                    <p className="text-[10px] opacity-60">{s.sub}</p>
                  </div>
                  <div className="text-right">
                    <p className="font-display text-lg font-bold tabular-nums">{value}</p>
                    <p className="text-[10px] opacity-60">{pctOfTop.toFixed(1)}%</p>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
