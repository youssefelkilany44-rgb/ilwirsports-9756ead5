import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { RefreshCw } from "lucide-react";
import type { ReactNode } from "react";
import { useStaffLens } from "@/hooks/use-staff-lens";
import {
  getHomeFeedDiagnostics,
  type HomeFeedDiagRow,
} from "@/lib/home-feed-diagnostics.functions";
import {
  getStaffPulse,
  type ErrorPulse,
  type NeedsActionPulse,
  type PulseSection,
  type SignupPulse,
  type VisitorPulse,
  type AuthGatePulse,
  type JoinSpeedPulse,
  type PerformancePulse,
} from "@/lib/staff-pulse.functions";
import { Button } from "@/components/ui/button";
import type { AuthMethodsPulse, ErrorCause } from "@/lib/staff-health-summary";
import { DiagnosticsCard, type DiagnosticCheck } from "@/components/staff/DiagnosticsCard";
import { useI18n } from "@/lib/i18n";
import { HomeArticleAgentTodayCard } from "@/components/home/HomeArticleAgentTodayCard";

/** A carousel slower than this is reported as "Slow", not "Working". */
export const HOME_FEED_SLOW_MS = 800;

/** Plain-language names for the five carousel probes. */
const CAROUSEL_NAME_KEYS: Record<string, string> = {
  clubs: "staff.homeFeed.clubs",
  sessions: "staff.homeFeed.sessions",
  tournaments: "staff.homeFeed.tournaments",
  sponsors: "staff.homeFeed.sponsors",
  whatsapp_groups: "staff.homeFeed.whatsapp_groups",
};

/**
 * Staff diagnostics for the Home tab.
 *
 * Two levels, on purpose:
 *
 *  - The **staff pulse** (026 T041) is for any staff member with the lens on.
 *    `useStaffLens().enabled` already requires a server-confirmed staff role
 *    and the admin kill switch, so no second role check is invented here.
 *  - The **carousel probes** stay admin-only. They report table permissions,
 *    which is an admin concern; a store manager has no action to take on them.
 *
 * Both read from the server, which is where the real gate lives — hiding the
 * panel is presentation, never authorization.
 */
export function HomeFeedDiagnosticsPanel() {
  const { enabled, isAdmin } = useStaffLens();

  if (!enabled) return null;

  return (
    <div className="space-y-3">
      <StaffPulsePanel />
      {isAdmin ? <HomeArticleAgentTodayCard /> : null}
      {isAdmin ? <HomeFeedCarouselDiagnostics /> : null}
    </div>
  );
}

/**
 * The numbers a staff member checks first: signups, people hitting errors,
 * visitors, and what is waiting on them.
 *
 * Every tile renders independently. One section failing shows its own honest
 * message and leaves the other three with real numbers.
 */
export function StaffPulsePanel() {
  const { t, locale } = useI18n();
  const { isAdmin } = useStaffLens();
  const run = useServerFn(getStaffPulse);
  const q = useQuery({
    queryKey: ["staff-pulse"],
    queryFn: () => run(),
    // Counts move slowly; a minute of cache keeps the home tab from re-reading
    // six tables every time the staff member scrolls back to the top.
    staleTime: 60_000,
    gcTime: 300_000,
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
    retry: false,
  });

  const updatedAt = q.dataUpdatedAt
    ? new Date(q.dataUpdatedAt).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" })
    : undefined;

  return (
    <section
      data-testid="staff-pulse"
      aria-labelledby="staff-pulse-title"
      className="rounded-2xl border border-border bg-card p-4"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="staff-pulse-title" className="text-sm font-semibold">
              {t("staff.pulse.title")}
            </h2>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
              <span aria-hidden className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
              {q.isFetching ? "Syncing…" : "Live · 60s"}
            </span>
          </div>
          <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
            {t("staff.pulse.summary")} Auto-updates every minute while this panel is open.
          </p>
        </div>
        <Button
          variant="ghost"
          size="sm"
          className="min-h-11 min-w-11 shrink-0"
          onClick={() => q.refetch()}
          disabled={q.isFetching}
          aria-label={t("home.diagnostics.refresh")}
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${q.isFetching ? "animate-spin" : ""}`}
            aria-hidden="true"
          />
        </Button>
      </div>

      {q.isLoading ? (
        <p data-testid="staff-pulse-loading" className="mt-3 text-xs text-muted-foreground">
          {t("staff.pulse.loading")}
        </p>
      ) : q.error ? (
        <div
          data-testid="staff-pulse-error"
          role="alert"
          className="mt-3 rounded-xl border border-destructive/40 p-3 text-xs text-destructive"
        >
          <p>{t("staff.pulse.failed")}</p>
          <p className="mt-1 break-words text-[11px] opacity-80">{(q.error as Error).message}</p>
          <Button variant="outline" size="sm" className="mt-2 min-h-11" onClick={() => q.refetch()}>
            {t("staff.pulse.retry")}
          </Button>
        </div>
      ) : q.data ? (
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <SignupTile section={q.data.signups} />
          <ErrorsTile section={q.data.errors} showAdminLink={isAdmin} />
          <VisitorsTile section={q.data.visitors} />
          <NeedsActionTile section={q.data.needsAction} />
          <div className="sm:col-span-2"><AuthMethodsTile section={q.data.authMethods} locale={locale} /></div>
          {q.data.authGate && <AuthGateTile section={q.data.authGate} />}
          {q.data.joinSpeed && <JoinSpeedTile section={q.data.joinSpeed} />}
          <PerformanceTile section={q.data.performance} showAdminLink={isAdmin} />
        </div>
      ) : null}

      {updatedAt ? (
        <p className="mt-2 text-[11px] text-muted-foreground">
          {t("staff.diag.checked", { time: updatedAt })}
        </p>
      ) : null}
    </section>
  );
}

function Tile({ testId, label, children }: { testId: string; label: string; children: ReactNode }) {
  return (
    <div data-testid={testId} className="rounded-xl border border-border/60 p-3">
      <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
        {label}
      </p>
      <div className="mt-1.5 text-sm">{children}</div>
    </div>
  );
}

function SectionFailed() {
  const { t } = useI18n();
  return <p className="text-xs text-destructive">{t("staff.pulse.failed")}</p>;
}

/** A count that says "at least" when the read hit its row cap. */
function Count({ value, truncated }: { value: number; truncated?: boolean }) {
  const { t } = useI18n();
  if (truncated) return <>{t("staff.pulse.truncated", { count: value })}</>;
  return <>{value}</>;
}

function NumberCell({ value, label }: { value: number; label: string }) {
  return (
    <div className="min-w-0">
      <p className="text-lg font-semibold tabular-nums leading-tight">{value}</p>
      <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</p>
    </div>
  );
}

function SignupTile({ section }: { section: PulseSection<SignupPulse> }) {
  const { t } = useI18n();
  return (
    <Tile testId="staff-pulse-signups" label={t("staff.pulse.signups")}>
      {section.ok ? (
        <div className="flex items-start gap-4">
          <NumberCell value={section.value.today} label={t("staff.pulse.today")} />
          <NumberCell value={section.value.d2} label={t("staff.pulse.d2")} />
          <NumberCell value={section.value.d7} label={t("staff.pulse.d7")} />
        </div>
      ) : (
        <SectionFailed />
      )}
    </Tile>
  );
}

function ErrorsTile({ section, showAdminLink }: {
  section: PulseSection<ErrorPulse>;
  showAdminLink: boolean;
}) {
  const { t, locale } = useI18n();
  return (
    <Tile testId="staff-pulse-errors" label={t("staff.pulse.errors")}>
      {section.ok ? (
        <div className="space-y-2">
          <div className="flex items-start gap-4">
            <div className="min-w-0">
              <p className="text-lg font-semibold tabular-nums leading-tight">
                <Count value={section.value.users2d} truncated={section.value.truncated} />
              </p>
              <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
                {t("staff.pulse.d2")}
              </p>
            </div>
            <div className="min-w-0">
              <p className="text-lg font-semibold tabular-nums leading-tight">
                <Count value={section.value.users7d} truncated={section.value.truncated} />
              </p>
              <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
                {t("staff.pulse.d7")}
              </p>
            </div>
          </div>
          <p className="text-[10px] text-muted-foreground">
            People counts include known signed-in accounts only.
          </p>
          {typeof section.value.total7d === "number" && (
            <div className="space-y-1 border-t border-border/60 pt-2 text-xs">
              <p><strong><Count value={section.value.total7d} truncated={section.value.truncated} /></strong> incident reports in 7 days · <Count value={section.value.anonymous7d} truncated={section.value.truncated} /> anonymous</p>
              <p className="text-[10px] text-muted-foreground"><Count value={section.value.total2d} truncated={section.value.truncated} /> reports in 2 days. Repeat reports are not unique people.</p>
              {section.value.causes.length > 0 ? <ul aria-label="Most reported error categories" className="space-y-1">{section.value.causes.map(({ cause, count }) => <li key={cause} className="flex justify-between gap-2"><span className="text-muted-foreground">{ERROR_LABELS[cause]}</span><strong className="tabular-nums"><Count value={count} truncated={section.value.truncated} /></strong></li>)}</ul> : <p className="text-[10px] text-muted-foreground">{section.value.truncated ? "No reports in this partial sample." : "No incident reports in this window."}</p>}
              {section.value.truncated && <p className="text-[10px] text-amber-400">Partial sample — categories and counts may be incomplete.</p>}
              {section.value.latestAt && <p className="text-[10px] text-muted-foreground">Latest report: {new Date(section.value.latestAt).toLocaleString(locale, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kuala_Lumpur" })} MYT</p>}
              <p className="text-[10px] text-muted-foreground">Categories are diagnostic hints, not verified root causes.</p>
            </div>
          )}
          {showAdminLink && (
            <a href="/admin/errors"
              className="inline-flex min-h-11 items-center text-xs font-semibold text-emerald-300 underline underline-offset-2">
              Review causes, people and timestamps
            </a>
          )}
        </div>
      ) : (
        <SectionFailed />
      )}
    </Tile>
  );
}

function VisitorsTile({ section }: { section: PulseSection<VisitorPulse> }) {
  const { t } = useI18n();
  return (
    <Tile testId="staff-pulse-visitors" label={t("staff.pulse.visitors")}>
      {!section.ok ? (
        <SectionFailed />
      ) : section.value.tracked ? (
        <div className="flex items-start gap-4">
          <div className="min-w-0">
            <p className="text-lg font-semibold tabular-nums leading-tight">
              <Count value={section.value.visitors} truncated={section.value.truncated} />
            </p>
            <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
              {t("staff.pulse.d7")}
            </p>
          </div>
          <p className="self-center text-[11px] text-muted-foreground">
            {t("staff.pulse.events", { count: section.value.events })}
          </p>
        </div>
      ) : (
        <div data-testid="staff-pulse-not-tracked">
          <p className="text-xs font-medium">{t("staff.pulse.notTracked")}</p>
          <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
            {t("staff.pulse.notTrackedWhy")}
          </p>
        </div>
      )}
    </Tile>
  );
}

function NeedsActionTile({ section }: { section: PulseSection<NeedsActionPulse> }) {
  const { t } = useI18n();
  if (!section.ok) {
    return (
      <Tile testId="staff-pulse-needs-action" label={t("staff.pulse.needsAction")}>
        <SectionFailed />
      </Tile>
    );
  }

  const rows: Array<{ label: string; value: number }> = [
    { label: t("staff.pulse.clubJoins"), value: section.value.pendingClubJoins },
    { label: t("staff.pulse.openReports"), value: section.value.openReports },
    { label: t("staff.pulse.pendingPayments"), value: section.value.pendingPayments },
  ];
  const total = rows.reduce((sum, row) => sum + row.value, 0);

  return (
    <Tile testId="staff-pulse-needs-action" label={t("staff.pulse.needsAction")}>
      {total === 0 ? (
        <p data-testid="staff-pulse-empty" className="text-xs text-muted-foreground">
          {t("staff.pulse.empty")}
        </p>
      ) : (
        <ul className="space-y-1">
          {rows.map((row) => (
            <li key={row.label} className="flex items-baseline justify-between gap-2 text-xs">
              <span className="min-w-0 truncate text-muted-foreground">{row.label}</span>
              <span className="font-semibold tabular-nums">{row.value}</span>
            </li>
          ))}
        </ul>
      )}
    </Tile>
  );
}

/** Admin-only: are the five home carousels readable, and how fast? */
function HomeFeedCarouselDiagnostics() {
  const { t, locale } = useI18n();
  const run = useServerFn(getHomeFeedDiagnostics);
  const q = useQuery({
    queryKey: ["home-feed-diagnostics"],
    queryFn: () => run(),
    // Short-lived cache: dedupe rapid re-renders and tab focus refetches
    // (repeated per-table probes are expensive) while still surfacing
    // regressions within a couple of minutes.
    staleTime: 120_000,
    gcTime: 300_000,
    refetchOnWindowFocus: false,
    refetchOnMount: false,
    retry: false,
  });

  const rows = q.data?.rows ?? [];
  const checks = rows.map((r) => toCheck(r, t));
  const updatedAt = q.dataUpdatedAt
    ? new Date(q.dataUpdatedAt).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" })
    : undefined;

  return (
    <div className="space-y-2">
      <div className="flex justify-end">
        <Button
          variant="ghost"
          size="sm"
          className="min-h-11 min-w-11"
          onClick={() => q.refetch()}
          disabled={q.isFetching}
          aria-label={t("home.diagnostics.refresh")}
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${q.isFetching ? "animate-spin" : ""}`}
            aria-hidden="true"
          />
        </Button>
      </div>
      {q.isLoading ? (
        <p className="rounded-2xl border border-border bg-card p-4 text-xs text-muted-foreground">
          {t("home.diagnostics.running")}
        </p>
      ) : q.error ? (
        <p
          role="alert"
          className="rounded-2xl border border-destructive/40 bg-card p-4 text-xs text-destructive"
        >
          {(q.error as Error).message}
        </p>
      ) : (
        <DiagnosticsCard
          title={t("home.diagnostics.title")}
          summary={t("staff.homeFeed.summary")}
          checks={checks}
          updatedAt={updatedAt}
        />
      )}
    </div>
  );
}

function toCheck(
  r: HomeFeedDiagRow,
  t: (key: string, values?: Record<string, string | number>) => string,
): DiagnosticCheck {
  const seconds = (r.latencyMs / 1000).toFixed(2);
  const latency = t("staff.homeFeed.latency", { seconds });
  const name = CAROUSEL_NAME_KEYS[r.table] ? t(CAROUSEL_NAME_KEYS[r.table]) : r.table;
  const threshold = t("staff.homeFeed.under", { seconds: (HOME_FEED_SLOW_MS / 1000).toFixed(1) });

  if (!r.ok) {
    return {
      name,
      status: "fail",
      value: latency,
      threshold,
      whatItMeans: t("staff.homeFeed.failMeans"),
      whatToDo: t("staff.homeFeed.failTodo"),
      errorText: [r.table, r.code, r.message].filter(Boolean).join(" "),
    };
  }
  const rowsText = t("staff.homeFeed.rows", { count: r.count });
  if (r.latencyMs > HOME_FEED_SLOW_MS) {
    return {
      name,
      status: "warn",
      value: `${rowsText} · ${latency}`,
      threshold,
      whatItMeans: t("staff.homeFeed.slowMeans"),
      whatToDo: t("staff.homeFeed.slowTodo"),
    };
  }
  return { name, status: "ok", value: `${rowsText} · ${latency}`, threshold };
}


/**
 * R202 — two truthful, staff-only production health signals.
 * "No samples" must never appear as a green OK, and these are event
 * counts rather than unique people or completed payment confirmations.
 */
function AuthGateTile({ section }: { section: PulseSection<AuthGatePulse> }) {
  if (!section.ok) return (
    <Tile testId="staff-pulse-auth-gate" label="Authentication gate · 24h"><SectionFailed /></Tile>
  );
  const v = section.value;
  const issues = v.unconfirmedBoots + v.callbackFailed +
    v.callbackTimeout + v.oauthErrorOccurrences;
  const status = issues > 0
    ? "Attention: auth failures observed"
    : v.truncated
      ? "Partial auth sample — status uncertain"
      : v.confirmedBoots > 0
      ? "Auth gate responding"
      : "Awaiting auth-boot measurements";
  const dotColor = issues > 0
    ? "bg-amber-400"
    : v.confirmedBoots > 0 && !v.truncated
      ? "bg-emerald-400"
      : "bg-muted-foreground";
  return (
    <Tile testId="staff-pulse-auth-gate" label="Authentication gate · 24h">
      <div className="space-y-2" data-testid="staff-auth-gate-signal">
        <p className={`flex items-center gap-2 ${issues > 0 ? "text-amber-400" : v.confirmedBoots > 0 && !v.truncated ? "text-emerald-300" : "text-muted-foreground"}`}>
          <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${dotColor}`} />
          <span>{status}</span>
        </p>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs tabular-nums">
          <span>Boot confirmed <strong>{v.confirmedBoots}</strong></span>
          <span>Boot unresolved <strong>{v.unconfirmedBoots}</strong></span>
          <span>Callback success <strong>{v.callbackSuccess}</strong></span>
          <span>Callback failed/slow <strong>{v.callbackFailed + v.callbackTimeout}</strong></span>
        </div>
        <p className="text-[10px] text-muted-foreground">
          Callback error occurrences: {v.oauthErrorOccurrences}. This measures
          client outcomes, not a bypass of server authorization.
          {v.truncated ? " Sample capped; some events may be missing." : ""}
        </p>
      </div>
    </Tile>
  );
}

function JoinSpeedTile({ section }: { section: PulseSection<JoinSpeedPulse> }) {
  if (!section.ok) return (
    <Tile testId="staff-pulse-join-speed" label="Session join speed · 24h"><SectionFailed /></Tile>
  );
  const v = section.value;
  const status = !v.tracked
    ? "Awaiting join-link timings"
    : v.unavailable > 0 || v.fast / Math.max(1, v.measured) < .8
      ? "Slow or failed join previews detected"
      : "Join link previews are responding quickly";
  const speedWarn = v.tracked && (v.unavailable > 0 || v.fast / Math.max(1, v.measured) < 0.8);
  const speedGood = v.tracked && !speedWarn;
  const speedDot = speedWarn ? "bg-amber-400" : speedGood ? "bg-emerald-400" : "bg-muted-foreground";
  return (
    <Tile testId="staff-pulse-join-speed" label="Session join speed · 24h">
      <div className="space-y-2" data-testid="staff-join-speed-signal">
        <p className={`flex items-center gap-2 ${speedWarn ? "text-amber-400" : speedGood ? "text-emerald-300" : "text-muted-foreground"}`}>
          <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${speedDot}`} />
          <span>{status}</span>
        </p>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs tabular-nums">
          <span>Ready within 3s <strong>{v.fast}/{v.measured}</strong></span>
          <span>Slow/failed <strong>{v.slow}</strong></span>
          <span>p95 <strong>{v.p95Ms === null ? "Not measured" : `${v.p95Ms} ms`}</strong></span>
        </div>
        <p className="text-[10px] text-muted-foreground">
          Separate join action events: {v.attempts} attempts, {v.joined} successes,
          {v.failed} failures. Events are not unique players or proof of payment.
          {v.truncated ? " Sample capped; some events may be missing." : ""}
        </p>
      </div>
    </Tile>
  );
}

const ERROR_LABELS: Record<ErrorCause, string> = {
  auth: "Authentication",
  network: "Network / timeout",
  assets: "Asset / chunk loading",
  storage: "Browser storage",
  render: "Client rendering",
  rate_limit: "Rate limiting",
  other: "Other / unclassified",
};

const METHOD_LABELS = { email: "Email", google: "Google", apple: "Apple" } as const;

function AuthMethodsTile({ section, locale }: { section?: PulseSection<AuthMethodsPulse>; locale: string }) {
  const value = section?.ok ? section.value : null;
  const rows = value?.methods ?? null;
  const methods = (["email", "google", "apple"] as const).map(method =>
    rows?.find(row => row.method === method) ?? {
      method, status: "unknown" as const, enabled: null, recentIdentities: null, lastSignIn: null,
    }
  );
  return (
    <Tile testId="staff-pulse-auth-methods" label="Sign-in health · 24h">
      <div className="grid gap-2 sm:grid-cols-3">
        {methods.map(row => {
          const status = row.enabled === false ? "Disabled in backend" :
            row.status === "recent" ? "Recent sign-in" : "Not verified";
          const color = row.status === "issue" ? "bg-red-400" :
            row.status === "recent" ? "bg-emerald-400" : "bg-muted-foreground";
          const stamp = row.lastSignIn ? new Date(row.lastSignIn).toLocaleTimeString(locale, {
            month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kuala_Lumpur",
          }) + " MYT" : null;
          return (
            <div key={row.method} data-testid={"auth-method-" + row.method} className="min-w-0 rounded-lg border border-border/60 px-2.5 py-2">
              <div className="flex items-center gap-2">
                <span aria-hidden="true" className={"h-2 w-2 shrink-0 rounded-full " + color} />
                <span className="text-xs font-semibold">{METHOD_LABELS[row.method]}</span>
              </div>
              <p className="mt-1 text-xs">{status}</p>
              <p className="mt-1 text-[10px] text-muted-foreground">
                {row.enabled === true ? "Backend enabled" : row.enabled === false ? "Backend disabled" : "Settings unavailable"}
              </p>
              <p className="text-[10px] text-muted-foreground">
                {row.recentIdentities === null ? "Sign-in evidence unavailable" :
                  row.recentIdentities + " identities observed" + (stamp ? " · Last " + stamp : "")}
              </p>
            </div>
          );
        })}
      </div>
      {!value && <p role="status" className="mt-2 text-xs text-amber-400">Provider health read unavailable.</p>}
      {value && value.unattributedReports > 0 && <p role="status" className="mt-2 text-xs text-amber-400">{value.unattributedReports} authentication issue reports{value.reportingIncomplete ? " in the sampled events" : ""} (provider unverified).</p>}
      {value?.reportingIncomplete && <p className="mt-1 text-[10px] text-amber-400">Partial or unavailable client telemetry; absence of reports is not a health check.</p>}
      <p className="mt-2 text-[10px] leading-relaxed text-muted-foreground">
        Recent identity activity is not continuous provider uptime. Legacy client reports are never assigned to a specific provider.
      </p>
    </Tile>
  );
}

function PerformanceTile({ section, showAdminLink }: { section?: PulseSection<PerformancePulse>; showAdminLink: boolean }) {
  const value = section?.ok ? section.value : null;
  const perfDot = value?.p95Ms == null ? "bg-muted-foreground" : value.p95Ms <= 500 ? "bg-emerald-400" : "bg-amber-400";
  return (
    <Tile testId="staff-pulse-performance" label="App responsiveness · 24h">
      <p className="flex items-center gap-2 text-xs">
        <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${perfDot}`} />
        <span>{value?.p95Ms != null ? "Tab-switch p95: " + value.p95Ms + " ms" : "Awaiting tab-switch timings"}</span>
      </p>
      {value && <p className="mt-1 text-[10px] text-muted-foreground">{value.samples} sampled timings{value.truncated ? " · Partial sample" : ""}. Not a full-page load or memory-leak check.</p>}
      {showAdminLink && <a href="/admin/perf" className="inline-flex min-h-11 items-center text-xs font-semibold text-emerald-300 underline underline-offset-2">Review performance measurements</a>}
    </Tile>
  );
}
