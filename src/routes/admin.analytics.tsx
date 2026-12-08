import { createFileRoute } from "@tanstack/react-router";
import { AdminSurfaceGuide } from "@/components/admin/AdminSurfaceGuide";
import { AdminTabGuide } from "@/components/admin/AdminTabGuide";
import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

import {
  TrendingDown,
  Users,
  Trophy,
  Loader2,
  Download,
  RefreshCw,
  AlertTriangle,
  Bug,
} from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { UsersEngagementAnalytics } from "@/components/admin/UsersEngagementAnalytics";
import { AdminVisitorActivity } from "@/components/admin/AdminVisitorActivity";
import { MissionControlTelemetry } from "@/components/admin/MissionControlTelemetry";
import {
  isAnalyticsDebugEnabled,
  setAnalyticsDebugEnabled,
} from "@/components/AnalyticsDebugOverlay";
import { getOnboardingFunnelHealth, debugUserOnboarding } from "@/lib/admin.functions";
import { getAdminAccountsTruth, getAdminOnboardingEvents } from "@/lib/admin-truth.functions";
import { AdminAccessDeniedNotice, isAdminDenied } from "@/components/admin/AdminAccessDeniedNotice";
import { toast } from "sonner";
import { confirmAdminExport, downloadCSV } from "@/lib/admin-export";
import {
  ONBOARDING_OUTCOME,
  ONBOARDING_STEPS,
  ONBOARDING_TOTAL_STEPS,
  ONBOARDING_VERSION,
} from "@/lib/onboarding-manifest";

type Row = { name: string; props: any; user_id: string | null; created_at: string };

function defaultFromDate(): string {
  const d = new Date(Date.now() - 30 * 86_400_000);
  return d.toISOString().slice(0, 10);
}
function defaultToDate(): string {
  return new Date().toISOString().slice(0, 10);
}
function shiftDate(iso: string, days: number): string {
  const d = new Date(iso);
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

const COHORT_ENTRY_DEFINITION =
  "A user is 'in' the window based on their FIRST onboarding_step_viewed event (fallback: earliest event of any kind). Once in-cohort, all of that user's events count regardless of when they occurred.";

function uidOfRow(r: Row): string {
  return r.user_id ?? "anon:" + ((r.props as any)?.session_id ?? r.created_at);
}

type CohortBundle = { rows: Row[]; firstEntry: Map<string, number>; cohort: Set<string> };

function buildCohort(rows: Row[], fromMs: number, toMs: number): CohortBundle {
  const firstEntry = new Map<string, number>();
  for (const r of rows) {
    if (r.name !== "onboarding_step_viewed") continue;
    const uid = uidOfRow(r);
    const t = new Date(r.created_at).getTime();
    const prev = firstEntry.get(uid);
    if (prev == null || t < prev) firstEntry.set(uid, t);
  }
  for (const r of rows) {
    const uid = uidOfRow(r);
    if (firstEntry.has(uid)) continue;
    const t = new Date(r.created_at).getTime();
    const prev = firstEntry.get(uid);
    if (prev == null || t < prev) firstEntry.set(uid, t);
  }
  const cohort = new Set<string>();
  for (const [uid, t] of firstEntry.entries()) {
    if (t >= fromMs && t <= toMs) cohort.add(uid);
  }
  return { rows: rows.filter((r) => cohort.has(uidOfRow(r))), firstEntry, cohort };
}

type CohortSummary = {
  started: number;
  completed: number;
  rate: number;
  stepCounts: { step: number; label: string; count: number; drop: number; dropPct: number }[];
};

function summarizeCohort(bundle: CohortBundle): CohortSummary {
  const stepUsers: Record<number, Set<string>> = {};
  for (const s of ONBOARDING_STEPS) stepUsers[s.index] = new Set();
  const completed = new Set<string>();
  for (const r of bundle.rows) {
    const uid = uidOfRow(r);
    if (r.name === "onboarding_step_viewed") {
      const s = Number((r.props as any)?.step ?? -1);
      if (stepUsers[s]) stepUsers[s].add(uid);
    } else if (r.name === "onboarding_completed") {
      completed.add(uid);
    }
  }
  const started = stepUsers[ONBOARDING_STEPS[0]?.index ?? 0]?.size ?? bundle.cohort.size;
  const stepCounts = ONBOARDING_STEPS.map((s, i) => {
    const count = stepUsers[s.index]?.size ?? 0;
    const prev = i === 0 ? count : (stepUsers[ONBOARDING_STEPS[i - 1].index]?.size ?? 0);
    const drop = i === 0 ? 0 : Math.max(0, prev - count);
    const dropPct = prev ? Math.round((drop / prev) * 100) : 0;
    return { step: s.index, label: s.founderLabel, count, drop, dropPct };
  });
  return {
    started,
    completed: completed.size,
    rate: started ? completed.size / started : 0,
    stepCounts,
  };
}

// Per-day trend series based on FIRST-ENTRY day (Started), completion day
// (Completed) and daily completion rate (Completed / Started that day).
function buildDailySeries(bundle: CohortBundle, fromIso: string, toIso: string) {
  const startedByDay = new Map<string, Set<string>>();
  const completedByDay = new Map<string, Set<string>>();
  for (const [uid, t] of bundle.firstEntry.entries()) {
    if (!bundle.cohort.has(uid)) continue;
    const day = new Date(t).toISOString().slice(0, 10);
    if (!startedByDay.has(day)) startedByDay.set(day, new Set());
    startedByDay.get(day)!.add(uid);
  }
  for (const r of bundle.rows) {
    if (r.name !== "onboarding_completed") continue;
    const uid = uidOfRow(r);
    const day = r.created_at.slice(0, 10);
    if (!completedByDay.has(day)) completedByDay.set(day, new Set());
    completedByDay.get(day)!.add(uid);
  }
  const out: { day: string; started: number; completed: number; rate: number }[] = [];
  if (!fromIso || !toIso) return out;
  const start = new Date(fromIso);
  const end = new Date(toIso);
  for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
    const day = d.toISOString().slice(0, 10);
    const s = startedByDay.get(day)?.size ?? 0;
    const c = completedByDay.get(day)?.size ?? 0;
    out.push({ day, started: s, completed: c, rate: s ? c / s : 0 });
  }
  return out;
}

export const Route = createFileRoute("/admin/analytics")({
  head: () => ({ meta: [{ title: "Onboarding Analytics · ILWIR" }] }),
  component: AdminAnalyticsPage,
});

function AdminAnalyticsPage() {
  // The browser's analytics_events RLS only exposes the current player's rows.
  // Founder-wide onboarding telemetry MUST come from the audited admin server
  // function; it is refreshed regularly and refuses partial exact reads.
  const adminEventsFn = useServerFn(getAdminOnboardingEvents);
  const adminEvents = useQuery({
    queryKey: ["admin-onboarding-events-v2"],
    queryFn: () => adminEventsFn(),
    staleTime: 30_000,
    refetchInterval: 60_000,
    retry: 1,
  });
  const rows: Row[] | null = (adminEvents.data?.rows as Row[] | undefined) ?? null;
  const rowTotal: number | null = adminEvents.data?.total ?? null;
  const err: string | null = adminEvents.error
    ? "Onboarding analytics could not load from the admin-authorized source."
    : null;
  const [filterFrom, setFilterFrom] = useState<string>(defaultFromDate);
  const [filterTo, setFilterTo] = useState<string>(defaultToDate);
  const [filterStep, setFilterStep] = useState<string>("all");
  const [filterSport, setFilterSport] = useState<string>("all");
  const [debugTarget, setDebugTarget] = useState<string | null>(null);
  const [pendingInspect, setPendingInspect] = useState<string>("");
  // Keep the Users analytics tab usable even if the independent onboarding
  // telemetry query is slow or fails. Never unmount it on a sibling error.
  const [analyticsTab, setAnalyticsTab] = useState<"onboarding" | "users" | "visitors">("onboarding");
  const [compareEnabled, setCompareEnabled] = useState<boolean>(false);
  const [compareFrom, setCompareFrom] = useState<string>(() => shiftDate(defaultFromDate(), -30));
  const [compareTo, setCompareTo] = useState<string>(() => shiftDate(defaultToDate(), -30));

  // Server-side read above retains the original exact, stable-ordered cohort
  // semantics without expanding browser RLS or forging historical events.

  // Cohort-based filter: a user belongs to the selected window based on when
  // they FIRST ENTERED the funnel (first onboarding_step_viewed) — NOT on
  // per-event timestamps. Once a user is in-cohort, ALL of their events count.
  const primaryBundle = useMemo(() => {
    if (!rows) return null;
    const fromMs = filterFrom ? new Date(filterFrom).getTime() : -Infinity;
    const toMs = filterTo ? new Date(filterTo).getTime() + 86_399_000 : Infinity;
    return buildCohort(rows, fromMs, toMs);
  }, [rows, filterFrom, filterTo]);
  const filteredRows = primaryBundle?.rows ?? null;

  const dailySeries = useMemo(
    () => (primaryBundle ? buildDailySeries(primaryBundle, filterFrom, filterTo) : []),
    [primaryBundle, filterFrom, filterTo],
  );

  const compareBundle = useMemo(() => {
    if (!rows || !compareEnabled) return null;
    const fromMs = compareFrom ? new Date(compareFrom).getTime() : -Infinity;
    const toMs = compareTo ? new Date(compareTo).getTime() + 86_399_000 : Infinity;
    return buildCohort(rows, fromMs, toMs);
  }, [rows, compareEnabled, compareFrom, compareTo]);

  const primarySummary = useMemo(
    () => (primaryBundle ? summarizeCohort(primaryBundle) : null),
    [primaryBundle],
  );
  const compareSummary = useMemo(
    () => (compareBundle ? summarizeCohort(compareBundle) : null),
    [compareBundle],
  );

  const funnel = useMemo(() => {
    if (!filteredRows) return null;
    const stepUsers: Record<number, Set<string>> = {};
    for (const s of ONBOARDING_STEPS) stepUsers[s.index] = new Set();
    const completedUsers = new Set<string>();
    // Unique-user sport picks: each user counted once per sport, no matter how
    // many times they toggle. Matches how the main funnel counts step users.
    const sportPickers: Record<string, Set<string>> = {};
    const pickedByUser: Map<string, Set<string>> = new Map();

    for (const r of filteredRows) {
      const uid = r.user_id ?? "anon:" + (r.props?.session_id ?? r.created_at);
      if (r.name === "onboarding_step_viewed") {
        const s = Number(r.props?.step ?? -1);
        if (stepUsers[s]) stepUsers[s].add(uid);
      } else if (r.name === "onboarding_completed") {
        completedUsers.add(uid);
      } else if (r.name === "onboarding_sport_selected") {
        const sport = String(r.props?.sport ?? "");
        if (sport) {
          if (!sportPickers[sport]) sportPickers[sport] = new Set();
          sportPickers[sport].add(uid);
          if (!pickedByUser.has(uid)) pickedByUser.set(uid, new Set());
          pickedByUser.get(uid)!.add(sport);
        }
      }
    }

    const droppedAfterPick: Record<string, number> = {};
    for (const [uid, sports] of pickedByUser.entries()) {
      if (!completedUsers.has(uid)) {
        for (const s of sports) {
          droppedAfterPick[s] = (droppedAfterPick[s] ?? 0) + 1;
        }
      }
    }

    const sportPicks: Record<string, number> = {};
    for (const [sport, users] of Object.entries(sportPickers)) {
      sportPicks[sport] = users.size;
    }

    const steps = ONBOARDING_STEPS.map((s) => {
      const users = stepUsers[s.index];
      const filtered =
        filterSport === "all"
          ? users
          : new Set([...users].filter((uid) => pickedByUser.get(uid)?.has(filterSport)));
      return { step: s.index, key: s.key, label: s.founderLabel, count: filtered.size };
    });
    const completed =
      filterSport === "all"
        ? completedUsers.size
        : [...completedUsers].filter((uid) => pickedByUser.get(uid)?.has(filterSport)).length;

    const allSports = Object.keys(sportPickers).sort();
    return { steps, completed, sportPicks, droppedAfterPick, allSports };
  }, [filteredRows, filterSport]);

  if (err || !funnel) {
    // Onboarding events and user engagement are independent server reads.
    // Do not blank the Users tab when onboarding telemetry is unavailable.
    return (
      <div className="space-y-4 p-4 md:p-6">
        <h1 className="font-display text-xl font-bold text-foreground">Onboarding &amp; User Analytics</h1>
        <p className="text-sm text-muted-foreground">
          Account completion comes from profiles; step analytics comes from browser events.
          A delayed or failed event read is not evidence that there are no registrations.
        </p>
        <Tabs value={analyticsTab} onValueChange={(value) => setAnalyticsTab(value as "onboarding" | "users" | "visitors")}>
          <TabsList aria-label="Analytics sections" className="h-auto min-h-11">
            <TabsTrigger value="onboarding" className="min-h-11">Onboarding</TabsTrigger>
            <TabsTrigger value="users" className="min-h-11">Users</TabsTrigger>
          <TabsTrigger value="visitors" className="min-h-11">Visitors</TabsTrigger>
          </TabsList>
          <TabsContent value="onboarding">
            {err ? (
              <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-foreground">
                <div>
                  <p className="font-semibold">Onboarding analytics temporarily unavailable</p>
                  <p className="mt-1 text-xs text-muted-foreground">{err} This is not evidence of zero registrations.</p>
                </div>
                <button type="button" onClick={() => adminEvents.refetch()} className="min-h-11 rounded-lg border border-rose-300/30 px-4 font-semibold hover:bg-rose-500/10">
                  Retry admin analytics
                </button>
              </div>
            ) : (
              <div role="status" className="flex items-center gap-2 rounded-lg border border-border bg-card p-4 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" /> Loading onboarding events…
              </div>
            )}
          </TabsContent>
          <TabsContent value="users">
            <UsersEngagementAnalytics />
          </TabsContent>
          <TabsContent value="visitors">
            <AdminVisitorActivity />
          </TabsContent>
        </Tabs>
      </div>
    );
  }

  const stepStart = funnel.steps[0]?.count || 1;
  const maxSport = Math.max(1, ...Object.values(funnel.sportPicks));
  const sportRows = Object.entries(funnel.sportPicks)
    .map(([sport, picks]) => ({
      sport,
      picks,
      dropped: funnel.droppedAfterPick[sport] ?? 0,
      dropRate: picks ? (funnel.droppedAfterPick[sport] ?? 0) / picks : 0,
    }))
    .sort((a, b) => b.picks - a.picks);

  const sharedFilters = {
    "Sport filter": filterSport,
    "Step filter (events CSV only)": filterStep,
  };

  const csvMeta = (label: string): (string | number)[][] => [
    ["# ILWIR Onboarding Analytics export"],
    ["# Export", label],
    ["# Cohort window (from)", filterFrom || "—"],
    ["# Cohort window (to)", filterTo || "—"],
    ["# Cohort entry definition", COHORT_ENTRY_DEFINITION],
    ["# Sport filter", filterSport],
    ["# Step filter (events only)", filterStep],
    ["# Onboarding manifest version", ONBOARDING_VERSION],
    ["# Exported at (UTC)", new Date().toISOString()],
    [],
  ];

  const exportFunnel = () => {
    if (
      !confirmAdminExport({
        label: "Wizard funnel CSV",
        rowCount: funnel.steps.length,
        from: filterFrom,
        to: filterTo,
        filters: sharedFilters,
      })
    )
      return;
    const data: (string | number)[][] = [
      ...csvMeta("Wizard funnel CSV"),
      ["Step", "Label", "Users", "Drop", "Drop %"],
    ];
    funnel.steps.forEach((s, i) => {
      const prev = i === 0 ? s.count : funnel.steps[i - 1].count;
      const drop = prev - s.count;
      const dropPct = prev ? Math.round((drop / prev) * 100) : 0;
      data.push([s.step + 1, s.label, s.count, i === 0 ? 0 : drop, i === 0 ? 0 : dropPct]);
    });
    downloadCSV(`onboarding-funnel-${new Date().toISOString().slice(0, 10)}.csv`, data);
  };

  const exportDropoff = () => {
    if (
      !confirmAdminExport({
        label: "Drop-off CSV",
        rowCount: sportRows.length,
        from: filterFrom,
        to: filterTo,
        filters: sharedFilters,
      })
    )
      return;
    const data: (string | number)[][] = [
      ...csvMeta("Drop-off CSV"),
      ["Sport", "Picks", "Dropped", "Drop rate %"],
    ];
    sportRows.forEach((r) =>
      data.push([r.sport, r.picks, r.dropped, Math.round(r.dropRate * 100)]),
    );
    downloadCSV(`onboarding-dropoff-${new Date().toISOString().slice(0, 10)}.csv`, data);
  };

  const exportEvents = () => {
    if (!filteredRows) return;
    const stepNum = filterStep === "all" ? null : Number(filterStep);
    const filtered = filteredRows.filter((r) => {
      if (stepNum != null) {
        const s = (r.props && (r.props as any).step) as number | undefined;
        if (s !== stepNum) return false;
      }
      return true;
    });
    if (
      !confirmAdminExport({
        label: "Events CSV",
        rowCount: filtered.length,
        from: filterFrom,
        to: filterTo,
        filters: sharedFilters,
      })
    )
      return;
    const data: (string | number)[][] = [
      ...csvMeta("Events CSV"),
      ["Created At", "Event", "Step", "User ID", "Props"],
    ];
    filtered.forEach((r) => {
      const s = (r.props && (r.props as any).step) as number | undefined;
      data.push([r.created_at, r.name, s ?? "", r.user_id ?? "", JSON.stringify(r.props ?? {})]);
    });
    const tag = [filterFrom || "all", filterTo || "all", filterStep].join("_");
    downloadCSV(`onboarding-events-${tag}.csv`, data);
  };

  return (
    <div className="p-6 space-y-8">
      <AdminSurfaceGuide routePattern="/admin/analytics" />
      <AdminTabGuide
        title="Sign-up onboarding funnel — NOT session-joining"
        storageKey="analytics-onboarding"
        summary="This page tracks ONLY the sign-up onboarding wizard (Welcome → Pick Sports → Skill → Position → Jersey Size). It does NOT track people joining sessions — that lives on the separate Join Funnel page. Numbers are cohort-based: a user is 'in' the selected window based on when they first entered the wizard, and counts unique users, never raw event volume."
        bullets={[
          "Started / Completed / rate + drop-off tables all reflect the From/To range (default: last 30 days).",
          "Sport drop-off counts distinct users who picked a sport but never completed — not event volume.",
          "Funnel health check panel below detects users who really finished onboarding (profiles.onboarded = true) but whose browser onboarding_completed event was dropped; the retired backfill button no longer exists — investigate the missing step instead of emitting synthetic events.",
          "For per-user forensics, use the 'User onboarding debug' panel — it also pulls that user's recent client_errors and personal_motivation_errors inline.",
        ]}
      />

      <div
        role="status"
        aria-live="polite"
        className="inline-flex max-w-full flex-wrap items-center gap-2 rounded-lg border border-emerald-500/25 bg-emerald-500/[0.04] px-3 py-2 text-[11px] text-foreground"
      >
        <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 font-medium uppercase tracking-widest text-[10px] text-foreground">
          Manifest locked
        </span>
        <span className="text-muted-foreground/80">
          Onboarding flow: <b>{ONBOARDING_TOTAL_STEPS} steps</b> · Manifest version:{" "}
          <b>{ONBOARDING_VERSION}</b>
        </span>
      </div>
      <AccountsTruthCards from={filterFrom} to={filterTo} />

      <MissionControlTelemetry />

      <header className="flex items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-foreground">Onboarding Funnel</h1>
          {rowTotal != null && rows && rowTotal > rows.length && (
            <p role="status" className="mt-2 rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-xs text-amber-200">
              These figures come from the newest {rows.length.toLocaleString()} of {rowTotal.toLocaleString()} onboarding
              events. They are capped until an aggregate replaces the row read.
            </p>
          )}
          <p className="mt-1 text-sm text-muted-foreground">
            Step-by-step drop-off and sport selection analysis.
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col text-[10px] uppercase tracking-wider text-muted-foreground">
            From
            <input
              type="date"
              value={filterFrom}
              onChange={(e) => setFilterFrom(e.target.value)}
              className="mt-1 rounded-md border border-border bg-card px-2 py-1.5 text-xs text-foreground"
            />
          </label>
          <label className="flex flex-col text-[10px] uppercase tracking-wider text-muted-foreground">
            To
            <input
              type="date"
              value={filterTo}
              onChange={(e) => setFilterTo(e.target.value)}
              className="mt-1 rounded-md border border-border bg-card px-2 py-1.5 text-xs text-foreground"
            />
          </label>
          <label className="flex flex-col text-[10px] uppercase tracking-wider text-muted-foreground">
            Step
            <select
              value={filterStep}
              onChange={(e) => setFilterStep(e.target.value)}
              className="mt-1 rounded-md border border-border bg-card px-2 py-1.5 text-xs text-foreground"
            >
              <option value="all">All</option>
              {ONBOARDING_STEPS.map((s) => (
                <option key={s.key} value={s.index}>
                  {s.index + 1}. {s.founderLabel}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col text-[10px] uppercase tracking-wider text-muted-foreground">
            Sport
            <select
              value={filterSport}
              onChange={(e) => setFilterSport(e.target.value)}
              className="mt-1 rounded-md border border-border bg-card px-2 py-1.5 text-xs text-foreground"
            >
              <option value="all">All sports</option>
              {funnel.allSports.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
          <button
            onClick={exportEvents}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-2 text-xs font-medium text-foreground hover:bg-card"
          >
            <Download className="h-3.5 w-3.5" /> Events CSV
          </button>
          <button
            onClick={exportFunnel}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-2 text-xs font-medium text-foreground hover:bg-card"
          >
            <Download className="h-3.5 w-3.5" /> Funnel CSV
          </button>
          <button
            onClick={exportDropoff}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-2 text-xs font-medium text-foreground hover:bg-card"
          >
            <Download className="h-3.5 w-3.5" /> Drop-off CSV
          </button>
        </div>
      </header>

      <div
        role="status"
        aria-live="polite"
        className="flex flex-wrap items-center gap-2 rounded-lg border border-emerald-500/25 bg-emerald-500/[0.04] px-3 py-2 text-[11px] text-foreground"
      >
        <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 font-medium uppercase tracking-widest text-[10px] text-foreground">
          Range in sync
        </span>
        <span className="text-muted-foreground/80">
          On-screen funnel + all CSV exports use <b>{filterFrom || "—"}</b> →{" "}
          <b>{filterTo || "—"}</b>
          {filterSport !== "all" && (
            <>
              {" "}
              · sport = <b>{filterSport}</b>
            </>
          )}
          {filterStep !== "all" && (
            <>
              {" "}
              · step filter (events CSV) = <b>{filterStep}</b>
            </>
          )}
          {" · "}
          <b>{filteredRows?.length ?? 0}</b> events in window
          {" · "}
          Browser telemetry without <b>{ONBOARDING_VERSION}</b> is legacy advisory data matched by
          step index only
        </span>
      </div>

      <Tabs value={analyticsTab} onValueChange={(value) => setAnalyticsTab(value as "onboarding" | "users" | "visitors")}>
        <TabsList aria-label="Analytics sections" className="h-auto min-h-11">
          <TabsTrigger value="onboarding" className="min-h-11">Onboarding</TabsTrigger>
          <TabsTrigger value="users" className="min-h-11">Users</TabsTrigger>
          <TabsTrigger value="visitors" className="min-h-11">Visitors</TabsTrigger>
        </TabsList>

        <TabsContent value="onboarding" className="space-y-8">
          <DebugOverlayToggle />

          <FunnelHealthPanel
            onInspect={(id) => {
              setDebugTarget(id);
              setPendingInspect(id);
              requestAnimationFrame(() => {
                document
                  .getElementById("user-debug-panel")
                  ?.scrollIntoView({ behavior: "smooth", block: "start" });
              });
            }}
          />

          <UserDebugPanel
            target={debugTarget}
            setTarget={setDebugTarget}
            initialInput={pendingInspect}
          />

          <section className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <Stat icon={Users} label="Started (Step 1)" value={stepStart} />
            <Stat icon={Trophy} label="Browser finish events" value={funnel.completed} />
            <Stat
              icon={TrendingDown}
              label="Browser finish rate"
              value={`${stepStart ? Math.round((funnel.completed / stepStart) * 100) : 0}%`}
            />
          </section>

          <TrendChartsSection series={dailySeries} from={filterFrom} to={filterTo} />

          <CompareRangeSection
            enabled={compareEnabled}
            setEnabled={setCompareEnabled}
            primaryFrom={filterFrom}
            primaryTo={filterTo}
            compareFrom={compareFrom}
            compareTo={compareTo}
            setCompareFrom={setCompareFrom}
            setCompareTo={setCompareTo}
            primary={primarySummary}
            compare={compareSummary}
          />

          <PerStepDropoffSection summary={primarySummary} />

          <section>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-xs uppercase tracking-[0.2em] text-muted-foreground">
                Per-step unique users{" "}
                {filterSport !== "all" && (
                  <span className="ml-1 rounded bg-emerald-500/20 px-1.5 py-0.5 text-[9px] normal-case tracking-normal text-foreground">
                    sport: {filterSport}
                  </span>
                )}
              </h2>
              <span className="text-[10px] text-muted-foreground">
                Same date range as CSV exports
              </span>
            </div>
            <div className="mb-6 flex h-32 items-end gap-2 rounded-xl border border-border bg-card p-3">
              {funnel.steps.map((s) => {
                const max = Math.max(1, ...funnel.steps.map((x) => x.count));
                const h = (s.count / max) * 100;
                return (
                  <div key={s.step} className="flex flex-1 flex-col items-center gap-1">
                    <div className="flex w-full flex-1 items-end">
                      <div
                        className="w-full rounded-t bg-gradient-to-t from-emerald-600 to-emerald-300 transition-all"
                        style={{ height: `${h}%`, minHeight: s.count > 0 ? "2px" : "0" }}
                        title={`${s.label}: ${s.count} users`}
                      />
                    </div>
                    <div className="text-[9px] text-foreground">{s.count}</div>
                    <div className="w-full truncate text-center text-[9px] uppercase tracking-widest text-muted-foreground">
                      {s.step + 1}
                    </div>
                  </div>
                );
              })}
            </div>
            <h2 className="mb-3 text-xs uppercase tracking-[0.2em] text-muted-foreground">Funnel</h2>

            {stepStart === 0 && (
              <div
                data-testid="analytics-empty-state"
                className="mb-4 rounded-xl border border-emerald-500/30 bg-emerald-500/[0.04] p-4 text-center"
              >
                <p className="text-sm font-semibold text-amber-200">No wizard-step events in this range</p>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  These bars measure browser onboarding events only — not completed registrations.
                  Check the profile-based truth cards above for actual accounts and completed onboarding.
                  If profiles show completions but this chart is empty, investigate the telemetry-coverage
                  warning and event delivery before interpreting this as drop-off.
                </p>
              </div>
            )}

            <div className="space-y-2">
              {funnel.steps.map((s, i) => {
                const prev = i === 0 ? s.count : funnel.steps[i - 1].count;
                const drop = prev - s.count;
                const dropPct = prev ? Math.round((drop / prev) * 100) : 0;
                const widthPct = stepStart ? (s.count / stepStart) * 100 : 0;
                return (
                  <div
                    key={s.step}
                    className="rounded-xl border border-border bg-card p-3"
                  >
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-foreground">
                        Step {s.step + 1} · {s.label}
                      </span>
                      <span className="text-muted-foreground">
                        {s.count} users
                        {i > 0 && drop > 0 && (
                          <span className="ml-2 text-rose-300/80">
                            −{drop} ({dropPct}%)
                          </span>
                        )}
                      </span>
                    </div>
                    <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-emerald-950/60">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-emerald-300"
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/[0.04] p-3">
              <div className="flex items-center justify-between gap-3 text-sm">
                <span className="text-amber-100">Browser finish events</span>
                <span className="text-amber-100/80">{funnel.completed} users</span>
              </div>
              <p className="mt-1 text-[11px] text-amber-100/70">
                Advisory telemetry only. The canonical outcome is the separate{" "}
                <b>{ONBOARDING_OUTCOME.founderLabel}</b> truth card above from{" "}
                <code>{ONBOARDING_OUTCOME.source}</code>.
              </p>
            </div>
          </section>

          <section>
            <h2 className="mb-3 text-xs uppercase tracking-[0.2em] text-muted-foreground">
              Drop-off by Sport Selection
            </h2>
            <div
              data-admin-scroll-region
              role="region"
              aria-label="Drop-off by sport selection table"
              tabIndex={0}
              className="w-full overflow-x-auto rounded-xl border border-border bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
            >
              <table className="min-w-max text-sm">
                <thead className="bg-card text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 text-left font-medium">Sport</th>
                    <th className="px-3 py-2 text-right font-medium">Picks</th>
                    <th className="px-3 py-2 text-right font-medium">Dropped</th>
                    <th className="px-3 py-2 text-right font-medium">Drop rate</th>
                    <th className="px-3 py-2 text-left font-medium">Volume</th>
                  </tr>
                </thead>
                <tbody>
                  {sportRows.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-3 py-6 text-center text-muted-foreground">
                        No sport selections recorded yet.
                      </td>
                    </tr>
                  )}
                  {sportRows.map((r) => (
                    <tr key={r.sport} className="border-t border-border">
                      <td className="px-3 py-2 text-foreground">{r.sport}</td>
                      <td className="px-3 py-2 text-right text-foreground">{r.picks}</td>
                      <td className="px-3 py-2 text-right text-rose-300/80">{r.dropped}</td>
                      <td className="px-3 py-2 text-right text-muted-foreground">
                        {Math.round(r.dropRate * 100)}%
                      </td>
                      <td className="px-3 py-2">
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-emerald-950/60">
                          <div
                            className="h-full bg-emerald-400"
                            style={{ width: `${(r.picks / maxSport) * 100}%` }}
                          />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </TabsContent>

        <TabsContent value="users">
          <UsersEngagementAnalytics />
        </TabsContent>
        <TabsContent value="visitors">
          <AdminVisitorActivity />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function Stat({ icon: Icon, label, value }: { icon: any; label: string; value: string | number }) {
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <div className="flex items-center gap-2 text-muted-foreground text-xs uppercase tracking-[0.18em]">
        <Icon className="h-3.5 w-3.5" /> {label}
      </div>
      <div className="mt-2 font-display text-2xl text-foreground">{value}</div>
    </div>
  );
}

function DebugOverlayToggle() {
  const [on, setOn] = useState(false);
  useEffect(() => setOn(isAnalyticsDebugEnabled()), []);
  const toggle = () => {
    const next = !on;
    setAnalyticsDebugEnabled(next);
    setOn(next);
  };
  return (
    <section className="rounded-xl border border-border bg-card p-4">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-sm font-semibold text-foreground">
            Analytics debug overlay
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Show a floating panel of recent analytics events on every page. Stored locally in this
            browser only.
          </p>
        </div>
        <button
          onClick={toggle}
          aria-pressed={on}
          aria-label={on ? "Toggle setting on" : "Toggle setting off"}
          className={
            "inline-flex h-7 w-12 items-center rounded-full border transition " +
            (on
              ? "border-emerald-500 bg-emerald-500/30 justify-end"
              : "border-emerald-900/60 bg-card justify-start")
          }
        >
          <span className="mx-0.5 h-6 w-6 rounded-full bg-emerald-100" />
        </button>
      </div>
    </section>
  );
}

function AccountsTruthCards({ from, to }: { from: string; to: string }) {
  const fn = useServerFn(getAdminAccountsTruth);
  const { data, isLoading, refetch, isFetching, dataUpdatedAt, error } = useQuery({
    queryKey: ["admin-accounts-truth", from, to],
    queryFn: () => fn({ data: { from: from || null, to: to || null } }),
    staleTime: 30_000,
  });
  const c = data?.cards;
  return (
    <section className="rounded-xl border border-emerald-500/25 bg-emerald-500/[0.03] p-4">
      <div className="mb-3 flex items-center justify-between">
        <div>
          <h2 className="font-display text-sm font-bold text-foreground">
            Truth cards — real profile data
          </h2>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            Source: <code>profiles.created_at</code> · <code>profiles.onboarded</code>. Range:{" "}
            <b>{from || "all-time"}</b> → <b>{to || "now"}</b>.
            {dataUpdatedAt ? ` · updated ${new Date(dataUpdatedAt).toLocaleTimeString()}` : ""}
          </p>
        </div>
        <button
          onClick={() => refetch()}
          className="inline-flex items-center gap-1.5 rounded-md border border-emerald-300/20 bg-emerald-300/10 px-3 py-1.5 text-[12px] font-medium text-foreground hover:bg-emerald-300/20"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} /> Refresh
        </button>
      </div>
      {error && <AdminAccessDeniedNotice surface="Accounts truth read" error={error} />}
      {error && !isAdminDenied(error) && (
        <p className="text-xs text-rose-300">{(error as Error).message}</p>
      )}
      {isLoading || !c ? (
        <div className="grid gap-3 sm:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="h-20 animate-pulse rounded-lg border border-border bg-emerald-500/[0.02]"
            />
          ))}
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-4">
          <TruthCard
            label="Accounts created"
            value={c.accounts_created}
            hint="profiles.created_at"
          />
          <TruthCard
            label={ONBOARDING_OUTCOME.founderLabel}
            value={c.onboarding_complete}
            hint={`${ONBOARDING_OUTCOME.source} = true`}
          />
          <TruthCard
            label="Still onboarding"
            value={c.still_onboarding}
            hint="created − onboarded"
          />
          <TruthCard
            label="Completion-event coverage"
            value={c.observed_event_coverage}
            hint={
              c.telemetry_gap > 0
                ? `Gap: ${c.telemetry_gap} fewer completion events than completed profiles`
                : "Completion-event count meets profile total"
            }
            tone={c.telemetry_gap > 0 ? "warn" : "ok"}
          />
        </div>
      )}
      {c && c.telemetry_gap > 0 && (
        <p className="mt-3 rounded border border-amber-500/25 bg-amber-500/[0.03] px-2 py-1.5 text-[11px] text-amber-100">
          Completion-event gap detected. Some completed profiles have no matching
          <code className="mx-1">onboarding_completed</code> event in this date window.
          Check event delivery, cohort filters and timezone boundaries; do NOT emit synthetic events.
        </p>
      )}
    </section>
  );
}

function TruthCard({
  label,
  value,
  hint,
  tone = "ok",
}: {
  label: string;
  value: number;
  hint: string;
  tone?: "ok" | "warn";
}) {
  return (
    <div
      className={`rounded-lg border p-3 ${tone === "warn" ? "border-amber-500/30 bg-amber-500/[0.04]" : "border-emerald-500/20 bg-card"}`}
    >
      <p className="text-[10px] uppercase tracking-widest text-muted-foreground">{label}</p>
      <p className="mt-1 font-display text-2xl font-bold text-foreground">
        {value.toLocaleString()}
      </p>
      <p className="mt-0.5 truncate text-[10px] text-muted-foreground">{hint}</p>
    </div>
  );
}

function FunnelHealthPanel({ onInspect }: { onInspect: (userId: string) => void }) {
  const healthFn = useServerFn(getOnboardingFunnelHealth);
  const { data, isLoading, refetch } = useQuery({
    queryKey: ["onboarding-funnel-health"],
    queryFn: () => healthFn(),
    refetchInterval: 60_000,
  });

  const drift = (data?.missing_completed_count ?? 0) > 0;

  return (
    <section
      className={
        "rounded-xl border p-4 " +
        (drift ? "border-amber-500/40 bg-amber-500/[0.04]" : "border-border bg-card")
      }
    >
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 font-display text-sm font-semibold text-foreground">
            {drift ? (
              <AlertTriangle className="h-4 w-4 text-amber-300" />
            ) : (
              <Trophy className="h-4 w-4 text-emerald-300" />
            )}
            Telemetry coverage gap (read-only)
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Compares real onboarded profiles against the observed
            <code className="mx-1 text-muted-foreground">onboarding_completed</code> browser events. A
            gap means the browser event was dropped — <b>not</b> that the user failed to sign up.
            Backfill has been retired; the source of truth for accounts is{" "}
            <code className="text-muted-foreground">profiles.created_at</code>.
          </p>
          {isLoading ? (
            <p className="mt-3 text-xs text-muted-foreground">Checking…</p>
          ) : data ? (
            <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-[11px] text-muted-foreground/80 sm:grid-cols-4">
              <Metric label="Completed events" value={data.completed_user_count} />
              <Metric label="PFC events" value={data.profile_fields_completed_user_count} />
              <Metric label="Onboarded profiles" value={data.onboarded_profile_count} />
              <Metric
                label="Telemetry gap"
                value={data.missing_completed_count}
                tone={drift ? "warn" : "ok"}
              />
            </div>
          ) : null}
          {data && data.sample_missing_user_ids.length > 0 && (
            <details className="mt-3 text-[11px] text-muted-foreground">
              <summary className="cursor-pointer text-amber-200">
                {data.sample_missing_user_ids.length} sample user_id(s) with no browser event
              </summary>
              <ul className="mt-2 space-y-1 font-mono text-[10px]">
                {data.sample_missing_user_ids.map((id: string) => (
                  <li
                    key={id}
                    className="flex items-center justify-between gap-2 rounded border border-border bg-card px-2 py-1"
                  >
                    <span className="truncate text-muted-foreground">{id}</span>
                    <button
                      type="button"
                      onClick={() => onInspect(id)}
                      className="shrink-0 rounded border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-[9px] uppercase tracking-widest text-foreground hover:bg-emerald-500/20"
                    >
                      View details
                    </button>
                  </li>
                ))}
              </ul>
            </details>
          )}
          <p className="mt-3 rounded border border-amber-500/20 bg-amber-500/[0.03] px-2 py-1.5 text-[10px] text-amber-200/80">
            Recommended action for a gap: investigate the onboarding step where the event is
            missing. Do NOT emit synthetic events. The retired backfill button has been removed.
          </p>
        </div>
        <div className="flex flex-col gap-2">
          <button
            onClick={() => refetch()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-2 text-xs font-medium text-foreground hover:bg-card"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Recheck
          </button>
        </div>
      </div>
    </section>
  );
}

function Metric({ label, value, tone }: { label: string; value: number; tone?: "ok" | "warn" }) {
  return (
    <div>
      <div className="text-[10px] uppercase tracking-widest text-muted-foreground">{label}</div>
      <div
        className={
          "font-display text-base " + (tone === "warn" ? "text-amber-200" : "text-foreground")
        }
      >
        {value}
      </div>
    </div>
  );
}

function UserDebugPanel({
  target,
  setTarget,
  initialInput,
}: {
  target: string | null;
  setTarget: (id: string | null) => void;
  initialInput?: string;
}) {
  const debugFn = useServerFn(debugUserOnboarding);
  const [input, setInput] = useState(initialInput ?? "");
  const [highlight, setHighlight] = useState<null | "client" | "motivation">(null);
  const [qfStep, setQfStep] = useState<string>("all");
  const [qfSport, setQfSport] = useState<string>("all");
  const [qfCompletion, setQfCompletion] = useState<"all" | "completed" | "not_completed">("all");
  useEffect(() => {
    if (initialInput) setInput(initialInput);
  }, [initialInput]);
  const jumpTo = (kind: "client" | "motivation") => {
    const id = kind === "client" ? "user-debug-client-errors" : "user-debug-motivation-errors";
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
    setHighlight(kind);
    window.setTimeout(() => setHighlight((h) => (h === kind ? null : h)), 2200);
  };
  const highlightCls = (kind: "client" | "motivation") =>
    highlight === kind
      ? "ring-2 ring-emerald-400/70 shadow-[0_0_0_4px_rgba(16,185,129,0.15)] transition-shadow duration-500"
      : "transition-shadow duration-500";
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    input.trim(),
  );

  const { data, isFetching, error } = useQuery({
    queryKey: ["onboarding-user-debug", target],
    queryFn: () => debugFn({ data: { userId: target as string } }),
    enabled: !!target,
  });

  const { data: clientErrs } = useQuery({
    queryKey: ["user-debug-client-errors", target],
    enabled: !!target,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("client_errors")
        .select("id, source, message, route, occurrences, last_seen_at")
        .eq("user_id", target as string)
        .order("last_seen_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      return data ?? [];
    },
  });

  const { data: motivationErrs } = useQuery({
    queryKey: ["user-debug-motivation-errors", target],
    enabled: !!target,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("personal_motivation_errors")
        .select("at, reason, surface, path, message, request_id")
        .eq("user_id", target as string)
        .order("at", { ascending: false })
        .limit(50);
      if (error) throw error;
      return data ?? [];
    },
  });

  return (
    <section
      id="user-debug-panel"
      className="rounded-xl border border-border bg-card p-4 scroll-mt-4"
    >
      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className="flex items-center gap-2 font-display text-sm font-semibold text-foreground">
            <Bug className="h-4 w-4 text-emerald-300" />
            User onboarding debug
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Inspect every onboarding event a user emitted, plus the localStorage
            <code className="mx-1 text-muted-foreground">trackOnce</code> keys we expect for them.
          </p>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="user_id (uuid)"
          className="min-w-[280px] flex-1 rounded-md border border-border bg-card px-3 py-1.5 text-xs font-mono text-foreground"
        />
        <button
          onClick={() => isUuid && setTarget(input.trim())}
          disabled={!isUuid}
          className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-emerald-500/10 px-3 py-2 text-xs font-medium text-foreground hover:bg-emerald-500/20 disabled:opacity-40"
        >
          Inspect
        </button>
        {target && (
          <div className="flex flex-wrap items-center gap-1 text-[10px]">
            <span className="text-muted-foreground uppercase tracking-widest">Jump:</span>
            <a
              href="#user-debug-client-errors"
              onClick={(e) => {
                e.preventDefault();
                jumpTo("client");
              }}
              className="rounded border border-border bg-card px-2 py-0.5 text-foreground hover:bg-emerald-500/10"
            >
              client_errors
            </a>
            <a
              href="#user-debug-motivation-errors"
              onClick={(e) => {
                e.preventDefault();
                jumpTo("motivation");
              }}
              className="rounded border border-border bg-card px-2 py-0.5 text-foreground hover:bg-emerald-500/10"
            >
              motivation_errors
            </a>
          </div>
        )}
      </div>

      {error && <p className="mt-3 text-xs text-rose-300">{(error as any).message}</p>}
      {isFetching && (
        <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground">
          <Loader2 className="h-3 w-3 animate-spin" /> Loading…
        </p>
      )}
      {data && (
        <div className="mt-4 space-y-4 text-[11px] text-muted-foreground/80">
          <div>
            <div className="text-[10px] uppercase tracking-widest text-muted-foreground">Profile</div>
            <pre className="mt-1 max-h-32 overflow-auto rounded-md border border-border bg-card p-2 font-mono text-[10px] text-foreground">
              {JSON.stringify(data.profile, null, 2)}
            </pre>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-widest text-muted-foreground">
              trackOnce keys
            </div>
            <ul className="mt-1 space-y-1">
              {data.track_once_keys.map((k: any) => (
                <li
                  key={k.key}
                  className="flex items-center justify-between rounded-md border border-border bg-card px-2 py-1.5 font-mono text-[10px]"
                >
                  <span className="truncate text-muted-foreground/80">{k.ls_key}</span>
                  <span
                    className={
                      "ml-2 shrink-0 rounded-full px-2 py-0.5 text-[9px] uppercase tracking-widest " +
                      (k.emitted
                        ? "bg-emerald-500/20 text-muted-foreground"
                        : "bg-rose-500/15 text-rose-200")
                    }
                  >
                    {k.emitted ? "emitted" : "missing"}
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <div>
            {(() => {
              const events: any[] = data.events ?? [];
              const hasCompleted = events.some((e) => e.name === "onboarding_completed");
              const sportsInEvents = Array.from(
                new Set(events.map((e) => String(e.props?.sport ?? "")).filter(Boolean)),
              ).sort();
              const completionMatch =
                qfCompletion === "all" ||
                (qfCompletion === "completed" && hasCompleted) ||
                (qfCompletion === "not_completed" && !hasCompleted);
              const filtered = !completionMatch
                ? []
                : events.filter((e) => {
                    if (qfStep !== "all") {
                      const s = Number(e.props?.step ?? NaN);
                      if (s !== Number(qfStep)) return false;
                    }
                    if (qfSport !== "all") {
                      if (String(e.props?.sport ?? "") !== qfSport) return false;
                    }
                    return true;
                  });
              return (
                <>
                  <div className="mb-2 flex flex-wrap items-center gap-2">
                    <span className="text-[10px] uppercase tracking-widest text-muted-foreground">
                      Quick filters
                    </span>
                    <select
                      value={qfStep}
                      onChange={(e) => setQfStep(e.target.value)}
                      className="rounded-md border border-border bg-card px-2 py-1 text-[10px] text-foreground"
                    >
                      <option value="all">Any step</option>
                      {ONBOARDING_STEPS.map((s) => (
                        <option key={s.key} value={s.index}>
                          Step {s.index + 1}. {s.founderLabel}
                        </option>
                      ))}
                    </select>
                    <select
                      value={qfSport}
                      onChange={(e) => setQfSport(e.target.value)}
                      className="rounded-md border border-border bg-card px-2 py-1 text-[10px] text-foreground"
                    >
                      <option value="all">Any sport</option>
                      {sportsInEvents.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                    <select
                      value={qfCompletion}
                      onChange={(e) => setQfCompletion(e.target.value as any)}
                      className="rounded-md border border-border bg-card px-2 py-1 text-[10px] text-foreground"
                    >
                      <option value="all">Any completion</option>
                      <option value="completed">Completed only</option>
                      <option value="not_completed">Not completed only</option>
                    </select>
                    {(qfStep !== "all" || qfSport !== "all" || qfCompletion !== "all") && (
                      <button
                        type="button"
                        onClick={() => {
                          setQfStep("all");
                          setQfSport("all");
                          setQfCompletion("all");
                        }}
                        className="rounded border border-border bg-card px-2 py-1 text-[10px] text-muted-foreground hover:bg-emerald-900/30"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                  <div className="flex items-center justify-between text-[10px] uppercase tracking-widest text-muted-foreground">
                    <span>
                      Events ({filtered.length} of {data.counts.total})
                    </span>
                    <span>{data.counts.unique_names} unique names</span>
                  </div>
                  <div className="mt-1 max-h-72 overflow-auto rounded-md border border-border">
                    <table className="w-full text-left font-mono text-[10px]">
                      <thead className="sticky top-0 bg-emerald-950/60 text-muted-foreground">
                        <tr>
                          <th className="px-2 py-1">When</th>
                          <th className="px-2 py-1">Event</th>
                          <th className="px-2 py-1">Props</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filtered.length === 0 && (
                          <tr>
                            <td colSpan={3} className="px-2 py-3 text-center text-muted-foreground">
                              No events match the current filters.
                            </td>
                          </tr>
                        )}
                        {filtered.map((e: any, i: number) => (
                          <tr key={i} className="border-t border-border">
                            <td className="whitespace-nowrap px-2 py-1 text-muted-foreground">
                              {new Date(e.created_at).toISOString().slice(0, 19).replace("T", " ")}
                            </td>
                            <td className="px-2 py-1 text-foreground">{e.name}</td>
                            <td className="px-2 py-1 text-muted-foreground">
                              {JSON.stringify(e.props)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}
      {target && (
        <div className="mt-6 space-y-4 text-[11px] text-muted-foreground/80">
          <div
            id="user-debug-client-errors"
            className={`scroll-mt-4 rounded-md ${highlightCls("client")}`}
          >
            <div className="mb-1 text-[10px] uppercase tracking-widest text-muted-foreground">
              Client errors ({clientErrs?.length ?? 0}) — from client_errors
            </div>
            <div className="max-h-56 overflow-auto rounded-md border border-border">
              <table className="w-full text-left font-mono text-[10px]">
                <thead className="sticky top-0 bg-emerald-950/60 text-muted-foreground">
                  <tr>
                    <th className="px-2 py-1">Last seen</th>
                    <th className="px-2 py-1">Source</th>
                    <th className="px-2 py-1">Route</th>
                    <th className="px-2 py-1">Message</th>
                    <th className="px-2 py-1 text-right">×</th>
                  </tr>
                </thead>
                <tbody>
                  {(clientErrs ?? []).length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-2 py-3 text-center text-muted-foreground">
                        No client errors for this user.
                      </td>
                    </tr>
                  ) : (
                    (clientErrs ?? []).map((e: any) => (
                      <tr key={e.id} className="border-t border-border">
                        <td className="whitespace-nowrap px-2 py-1 text-muted-foreground">
                          {new Date(e.last_seen_at).toISOString().slice(0, 19).replace("T", " ")}
                        </td>
                        <td className="px-2 py-1 text-foreground">{e.source ?? "—"}</td>
                        <td className="px-2 py-1 text-muted-foreground">{e.route ?? "—"}</td>
                        <td className="px-2 py-1 text-muted-foreground">{e.message ?? "—"}</td>
                        <td className="px-2 py-1 text-right text-muted-foreground">
                          {e.occurrences ?? 1}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
          <div
            id="user-debug-motivation-errors"
            className={`scroll-mt-4 rounded-md ${highlightCls("motivation")}`}
          >
            <div className="mb-1 text-[10px] uppercase tracking-widest text-muted-foreground">
              Personal-motivation errors ({motivationErrs?.length ?? 0}) — from
              personal_motivation_errors
            </div>
            <div className="max-h-56 overflow-auto rounded-md border border-border">
              <table className="w-full text-left font-mono text-[10px]">
                <thead className="sticky top-0 bg-emerald-950/60 text-muted-foreground">
                  <tr>
                    <th className="px-2 py-1">When</th>
                    <th className="px-2 py-1">Reason</th>
                    <th className="px-2 py-1">Surface</th>
                    <th className="px-2 py-1">Path</th>
                    <th className="px-2 py-1">Message</th>
                  </tr>
                </thead>
                <tbody>
                  {(motivationErrs ?? []).length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-2 py-3 text-center text-muted-foreground">
                        No personal-motivation errors for this user.
                      </td>
                    </tr>
                  ) : (
                    (motivationErrs ?? []).map((e: any, i: number) => (
                      <tr key={i} className="border-t border-border">
                        <td className="whitespace-nowrap px-2 py-1 text-muted-foreground">
                          {new Date(e.at).toISOString().slice(0, 19).replace("T", " ")}
                        </td>
                        <td className="px-2 py-1 text-foreground">{e.reason ?? "—"}</td>
                        <td className="px-2 py-1 text-muted-foreground">{e.surface ?? "—"}</td>
                        <td className="px-2 py-1 text-muted-foreground">{e.path ?? "—"}</td>
                        <td className="px-2 py-1 text-muted-foreground">{e.message ?? "—"}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

function TrendChartsSection({
  series,
  from,
  to,
}: {
  series: { day: string; started: number; completed: number; rate: number }[];
  from: string;
  to: string;
}) {
  if (!series.length) return null;
  const maxStarted = Math.max(1, ...series.map((d) => d.started));
  const maxCompleted = Math.max(1, ...series.map((d) => d.completed));
  const chart = (
    label: string,
    values: number[],
    max: number,
    fmt: (n: number) => string,
    tone: "emerald" | "amber" | "sky",
  ) => {
    const barTone =
      tone === "amber"
        ? "from-amber-500 to-amber-300"
        : tone === "sky"
          ? "from-sky-500 to-sky-300"
          : "from-emerald-500 to-emerald-300";
    return (
      <div className="rounded-xl border border-border bg-card p-3">
        <div className="mb-2 flex items-center justify-between text-[10px] uppercase tracking-widest text-muted-foreground">
          <span>{label}</span>
          <span>{fmt(values[values.length - 1] ?? 0)} today</span>
        </div>
        <div className="flex h-24 items-end gap-[2px]">
          {values.map((v, i) => (
            <div
              key={i}
              className={`flex-1 rounded-t bg-gradient-to-t ${barTone}`}
              style={{ height: `${(v / max) * 100}%`, minHeight: v > 0 ? "2px" : "0" }}
              title={`${series[i].day}: ${fmt(v)}`}
            />
          ))}
        </div>
      </div>
    );
  };
  return (
    <section>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-xs uppercase tracking-[0.2em] text-muted-foreground">
          Daily trend · {from || "—"} → {to || "—"}
        </h2>
        <span className="text-[10px] text-muted-foreground">
          Started = cohort-entry day · Completed = completion day
        </span>
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        {chart(
          "Started",
          series.map((d) => d.started),
          maxStarted,
          (n) => String(n),
          "emerald",
        )}
        {chart(
          "Completed",
          series.map((d) => d.completed),
          maxCompleted,
          (n) => String(n),
          "sky",
        )}
        {chart(
          "Completion rate",
          series.map((d) => Math.round(d.rate * 100)),
          100,
          (n) => `${n}%`,
          "amber",
        )}
      </div>
    </section>
  );
}

function CompareRangeSection({
  enabled,
  setEnabled,
  primaryFrom,
  primaryTo,
  compareFrom,
  compareTo,
  setCompareFrom,
  setCompareTo,
  primary,
  compare,
}: {
  enabled: boolean;
  setEnabled: (v: boolean) => void;
  primaryFrom: string;
  primaryTo: string;
  compareFrom: string;
  compareTo: string;
  setCompareFrom: (v: string) => void;
  setCompareTo: (v: string) => void;
  primary: CohortSummary | null;
  compare: CohortSummary | null;
}) {
  const delta = (a: number, b: number) => {
    if (!b) return a ? "+∞" : "0";
    const pct = Math.round(((a - b) / b) * 100);
    return `${pct >= 0 ? "+" : ""}${pct}%`;
  };
  const tone = (a: number, b: number) =>
    a === b ? "text-muted-foreground" : a > b ? "text-emerald-300" : "text-rose-300";
  return (
    <section className="rounded-xl border border-border bg-card p-4">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-sm font-semibold text-foreground">
            Compare two date ranges
          </h2>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            Same cohort-entry definition applied to both windows.
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <label className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground/80">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              className="h-3.5 w-3.5 accent-emerald-400"
            />
            Enable compare
          </label>
          <label className="flex flex-col text-[10px] uppercase tracking-wider text-muted-foreground">
            Compare from
            <input
              type="date"
              value={compareFrom}
              onChange={(e) => setCompareFrom(e.target.value)}
              disabled={!enabled}
              className="mt-1 rounded-md border border-border bg-card px-2 py-1.5 text-xs text-foreground disabled:opacity-40"
            />
          </label>
          <label className="flex flex-col text-[10px] uppercase tracking-wider text-muted-foreground">
            Compare to
            <input
              type="date"
              value={compareTo}
              onChange={(e) => setCompareTo(e.target.value)}
              disabled={!enabled}
              className="mt-1 rounded-md border border-border bg-card px-2 py-1.5 text-xs text-foreground disabled:opacity-40"
            />
          </label>
        </div>
      </div>
      {!enabled ? (
        <p className="text-[11px] text-muted-foreground">
          Turn on compare to see how onboarding health changed between two windows.
        </p>
      ) : !primary || !compare ? (
        <p className="text-[11px] text-muted-foreground">Computing…</p>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {[
            {
              title: `Primary · ${primaryFrom} → ${primaryTo}`,
              s: primary,
              ref: compare,
            },
            {
              title: `Compare · ${compareFrom} → ${compareTo}`,
              s: compare,
              ref: primary,
            },
          ].map((col) => (
            <div
              key={col.title}
              className="rounded-lg border border-border bg-card p-3"
            >
              <div className="mb-2 text-[10px] uppercase tracking-widest text-muted-foreground">
                {col.title}
              </div>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div>
                  <div className="text-[9px] uppercase tracking-widest text-muted-foreground">
                    Started
                  </div>
                  <div className="font-display text-lg text-foreground">{col.s.started}</div>
                  <div className={`text-[10px] ${tone(col.s.started, col.ref.started)}`}>
                    {delta(col.s.started, col.ref.started)}
                  </div>
                </div>
                <div>
                  <div className="text-[9px] uppercase tracking-widest text-muted-foreground">
                    Completed
                  </div>
                  <div className="font-display text-lg text-foreground">{col.s.completed}</div>
                  <div className={`text-[10px] ${tone(col.s.completed, col.ref.completed)}`}>
                    {delta(col.s.completed, col.ref.completed)}
                  </div>
                </div>
                <div>
                  <div className="text-[9px] uppercase tracking-widest text-muted-foreground">
                    Rate
                  </div>
                  <div className="font-display text-lg text-foreground">
                    {Math.round(col.s.rate * 100)}%
                  </div>
                  <div className={`text-[10px] ${tone(col.s.rate, col.ref.rate)}`}>
                    {delta(Math.round(col.s.rate * 100), Math.round(col.ref.rate * 100))}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function PerStepDropoffSection({ summary }: { summary: CohortSummary | null }) {
  if (!summary) return null;
  return (
    <section>
      <h2 className="mb-3 text-xs uppercase tracking-[0.2em] text-muted-foreground">
        Per-step unique-user drop-off
      </h2>
      <div
        data-admin-scroll-region
        role="region"
        aria-label="Per-step drop-off table"
        tabIndex={0}
        className="w-full overflow-x-auto rounded-xl border border-border bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
      >
        <table className="min-w-max text-sm">
          <thead className="bg-card text-muted-foreground">
            <tr>
              <th className="px-3 py-2 text-left font-medium">Step</th>
              <th className="px-3 py-2 text-left font-medium">Label</th>
              <th className="px-3 py-2 text-right font-medium">Unique users</th>
              <th className="px-3 py-2 text-right font-medium">Dropped from prev</th>
              <th className="px-3 py-2 text-right font-medium">Drop-off rate</th>
            </tr>
          </thead>
          <tbody>
            {summary.stepCounts.map((s) => (
              <tr key={s.step} className="border-t border-border">
                <td className="px-3 py-2 text-foreground">{s.step + 1}</td>
                <td className="px-3 py-2 text-foreground">{s.label}</td>
                <td className="px-3 py-2 text-right text-foreground">{s.count}</td>
                <td className="px-3 py-2 text-right text-rose-300/80">{s.drop || "—"}</td>
                <td className="px-3 py-2 text-right text-muted-foreground">
                  {s.dropPct ? `${s.dropPct}%` : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
