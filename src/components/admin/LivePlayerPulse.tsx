import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getLivePlayerPulse, type PulseEvent } from "@/lib/admin-pulse.functions";
import { Button } from "@/components/ui/button";
import { RefreshCw, Radio, AlertTriangle } from "lucide-react";
import { TabGuide } from "@/components/admin/TabGuide";
import { Link } from "@tanstack/react-router";

interface Props {
  includeInternalTest: boolean;
  onToggleInternalTest: (v: boolean) => void;
  onOpenPlayer: (userId: string) => void;
}

const POLL_MS = 30_000;
const LEGACY_ONBOARDED_LABEL = "Completion time unavailable for legacy profile";

function freshness(generatedAt?: string, paused?: boolean): { label: string; tone: string } {
  if (!generatedAt) return { label: "Awaiting first fetch", tone: "bg-slate-800 text-slate-200" };
  const ageMs = Date.now() - Date.parse(generatedAt);
  if (paused)
    return {
      label: `Paused · ${Math.round(ageMs / 1000)}s old`,
      tone: "bg-amber-900/60 text-amber-100",
    };
  if (ageMs < POLL_MS + 5_000) return { label: "Fresh", tone: "bg-emerald-700/60 text-emerald-50" };
  if (ageMs < POLL_MS * 3)
    return { label: "Slightly stale", tone: "bg-amber-900/60 text-amber-100" };
  return { label: "Stale — refresh", tone: "bg-red-900/60 text-red-100" };
}

export function LivePlayerPulse({
  includeInternalTest,
  onToggleInternalTest,
  onOpenPlayer,
}: Props) {
  const pulseFn = useServerFn(getLivePlayerPulse);
  const [paused, setPaused] = useState(false);

  const q = useQuery({
    queryKey: ["admin-live-pulse", includeInternalTest],
    queryFn: () => pulseFn({ data: { includeInternalTest, limit: 80, windowHours: 24 } }),
    refetchInterval: paused ? false : POLL_MS,
    staleTime: 15_000,
  });

  const events = q.data?.events ?? [];
  const summary = q.data?.summary;
  const scopeLabel =
    summary?.scope === "all_accounts" ? "Including internal & test" : "Real players only";

  // Tick every 5s so the freshness banner re-computes even between polls.
  const [, setTick] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => setTick((n) => n + 1), 5_000);
    return () => window.clearInterval(t);
  }, []);
  const fresh = useMemo(
    () => freshness(summary?.generatedAt, paused),
    [summary?.generatedAt, paused, q.dataUpdatedAt],
  );

  // Track newly-arrived event id for a finite one-shot pulse animation.
  const lastSeenTopRef = useRef<string | null>(null);
  const [newlyArrivedId, setNewlyArrivedId] = useState<string | null>(null);
  useEffect(() => {
    const top = events[0]?.id ?? null;
    if (top && lastSeenTopRef.current && top !== lastSeenTopRef.current) {
      setNewlyArrivedId(top);
      const t = window.setTimeout(() => setNewlyArrivedId(null), 1400);
      return () => window.clearTimeout(t);
    }
    lastSeenTopRef.current = top;
  }, [events]);

  return (
    <div className="space-y-4">
      <TabGuide tab="live-pulse" />

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-900/40 bg-emerald-950/30 p-3">
        <div className="flex items-center gap-3 text-xs text-emerald-200/80">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-900/50 px-2 py-0.5 font-medium text-emerald-100">
            <Radio className="h-3 w-3" /> Refreshes every 30s
          </span>
          <span>{scopeLabel}</span>
          {summary && (
            <span
              className="text-emerald-200/70"
              title={`Server generatedAt: ${summary.generatedAt}`}
            >
              Last updated {new Date(summary.generatedAt).toLocaleTimeString()}
            </span>
          )}
          <span
            className={`inline-flex items-center gap-1 rounded px-2 py-0.5 font-medium ${fresh.tone}`}
          >
            {fresh.label}
          </span>
          {q.isFetching && !q.isLoading && <span className="text-emerald-200/50">Refreshing…</span>}
          {q.isError && (
            <span className="inline-flex items-center gap-1 rounded bg-red-900/50 px-2 py-0.5 text-red-100">
              <AlertTriangle className="h-3 w-3" /> Refresh failed
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-1 text-[11px] text-emerald-200/70">
            <input
              type="checkbox"
              checked={includeInternalTest}
              onChange={(e) => onToggleInternalTest(e.target.checked)}
            />
            Include internal/test
          </label>
          <Button size="sm" variant="outline" onClick={() => setPaused((p) => !p)}>
            {paused ? "Resume" : "Pause"}
          </Button>
          <Button size="sm" onClick={() => q.refetch()}>
            <RefreshCw className="mr-1 h-3 w-3" /> Refresh
          </Button>
        </div>
      </div>

      <SummaryStrip summary={summary} loading={q.isLoading || q.isError} />

      <div className="rounded-xl border border-emerald-900/40 bg-emerald-950/20">
        <div className="border-b border-emerald-900/40 px-4 py-2 text-xs uppercase tracking-wider text-emerald-200/60">
          Live Player Pulse · last{" "}
          {summary
            ? Math.round(
                (Date.parse(summary.windowEnd) - Date.parse(summary.windowStart)) / 3600000,
              )
            : 24}
          h
        </div>
        {q.isLoading && (
          <div className="px-4 py-6 text-sm text-emerald-200/50">Loading real events…</div>
        )}
        {q.isError && !q.data && (
          <div role="alert" className="space-y-2 px-4 py-6 text-sm text-rose-100">
            <p>Live player metrics could not be loaded. No zero-activity claim is being made.</p>
            <button
              type="button"
              onClick={() => void q.refetch()}
              className="min-h-11 rounded-lg border border-rose-400/40 px-3 text-xs"
            >
              Try again
            </button>
          </div>
        )}
        {!q.isLoading && !q.isError && events.length === 0 && (
          <div className="px-4 py-8 text-center text-sm text-emerald-200/60">
            No eligible real-player movement has been recorded in this period.
            <div className="mt-1 text-[11px] text-emerald-200/40">
              Eligible = active auth identity + account_classification = real. Internal, Test, Needs
              classification and orphaned accounts are excluded by default.
            </div>
          </div>
        )}
        <ul className="divide-y divide-emerald-900/40">
          {events.map((ev) => (
            <PulseRow
              key={ev.id}
              ev={ev}
              highlight={ev.id === newlyArrivedId}
              onOpenPlayer={onOpenPlayer}
            />
          ))}
        </ul>
      </div>

      {typeof q.data?.summary?.legacyOnboardedUnknownAt === "number" &&
        q.data.summary.legacyOnboardedUnknownAt > 0 && (
          <p className="rounded-md border border-amber-900/40 bg-amber-950/20 px-3 py-2 text-[11px] text-amber-200/80">
            {q.data.summary.legacyOnboardedUnknownAt} onboarded profile
            {q.data.summary.legacyOnboardedUnknownAt === 1 ? "" : "s"} predate the
            <code className="mx-1">profiles.onboarded_at</code> timestamp trigger. They are labelled{" "}
            <em>Completion time unavailable for legacy profile</em>
            and never fire a live onboarding-completed event.
          </p>
        )}

      <p className="text-[11px] text-emerald-200/40">
        Source:{" "}
        <code>
          profiles.onboarded_at / session_participants (first-ever + ongoing) / support_messages
          (player-authored) / payment_audit_logs / user_suspensions
          {q.data?.capabilities?.canSeeReports ? " / reports" : ""}
        </code>
        . Event ids are derived from stable server row ids and timestamps (<code>joined_at</code>,{" "}
        <code>attended_at</code>, <code>onboarded_at</code>, <code>support_messages.id</code>,{" "}
        <code>payment_audit_logs.id</code>) so 30s polling cannot re-emit an unchanged event.
        Freshness: polling every 30 seconds. Realtime disabled — no fake green connection state.
      </p>
    </div>
  );
}

function SummaryStrip({ summary, loading }: { summary?: any; loading: boolean }) {
  const legacyCount =
    typeof summary?.legacyOnboardedUnknownAt === "number" ? summary.legacyOnboardedUnknownAt : 0;
  const onbToday = summary?.onboardingCompletedToday;
  const onbHint =
    legacyCount > 0
      ? `profiles.onboarded_at · ${legacyCount} legacy profile${legacyCount === 1 ? "" : "s"}: ${LEGACY_ONBOARDED_LABEL}`
      : "profiles.onboarded_at (legacy → unavailable)";
  const onbEmptyLabel =
    !loading && (onbToday === 0 || onbToday === undefined) && legacyCount > 0
      ? LEGACY_ONBOARDED_LABEL
      : null;

  const cells = [
    { key: "onlineNow", label: "Online now", value: summary?.onlineNow, hint: "seen within 5 min" },
    {
      key: "active7d",
      label: "Active 7d",
      value: summary?.active7d,
      hint: "presence in last 7 days",
    },
    { key: "newToday", label: "New today", value: summary?.newToday, hint: "accounts created" },
    { key: "new7d", label: "New 7d", value: summary?.new7d, hint: "accounts created" },
    {
      key: "onbToday",
      label: "Onboarded today",
      value: onbToday,
      hint: onbHint,
      emptyLabel: onbEmptyLabel,
    },
    {
      key: "firstAtt",
      label: "First attendance today",
      value: summary?.firstAttendanceToday,
      hint: "earliest ever per player",
    },
    {
      key: "support",
      label: "Open support",
      value: summary?.openSupport,
      hint: "player-initiated threads",
    },
    {
      key: "payments",
      label: "Pending payments",
      value: summary?.pendingPaymentsAggregate,
      hint: "aggregate, not a live event",
    },
    {
      key: "safety",
      label: "Safety attention",
      value: summary?.urgentSafety,
      hint: "active suspensions + open reports",
    },
  ];
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
      {cells.map((c) => (
        <div
          key={c.key}
          className="rounded-lg border border-emerald-900/40 bg-emerald-950/30 px-3 py-2"
          title={c.hint}
        >
          <div className="text-[10px] uppercase tracking-wider text-emerald-200/50">{c.label}</div>
          <div className="mt-0.5 text-lg font-semibold tabular-nums text-emerald-50">
            {loading ? "—" : (c.value ?? 0)}
          </div>
          <div className="text-[10px] text-emerald-200/40">{c.hint}</div>
          {(c as any).emptyLabel && (
            <div className="mt-1 text-[10px] italic text-amber-200/70">{(c as any).emptyLabel}</div>
          )}
        </div>
      ))}
    </div>
  );
}

function PulseRow({
  ev,
  highlight,
  onOpenPlayer,
}: {
  ev: PulseEvent;
  highlight: boolean;
  onOpenPlayer: (id: string) => void;
}) {
  const sev =
    ev.severity === "urgent"
      ? "text-red-300"
      : ev.severity === "warn"
        ? "text-amber-300"
        : "text-emerald-300";
  return (
    <li
      className={`flex items-start gap-3 px-4 py-2.5 transition-colors ${
        highlight ? "motion-safe:animate-[pulse_1.2s_ease-out_1] bg-emerald-500/10" : ""
      }`}
    >
      <div className={`mt-1 h-1.5 w-1.5 shrink-0 rounded-full ${sev.replace("text-", "bg-")}`} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 text-sm">
          <span className={`font-medium ${sev}`}>{ev.action}</span>
          <button
            type="button"
            onClick={() => onOpenPlayer(ev.user_id)}
            className="truncate text-emerald-100 hover:underline"
          >
            {ev.display_name || ev.username || ev.user_id.slice(0, 8)}
          </button>
          {ev.city && <span className="text-[11px] text-emerald-200/50">· {ev.city}</span>}
        </div>
        <div className="mt-0.5 flex items-center gap-2 text-[11px] text-emerald-200/40">
          <span>{new Date(ev.ts).toLocaleString()}</span>
          <span>·</span>
          <code>{ev.source}</code>
          {ev.entity_href && (
            <>
              <span>·</span>
              <Link
                to={ev.entity_href as any}
                className="underline underline-offset-2 hover:text-emerald-200"
              >
                {ev.entity_label || "open"}
              </Link>
            </>
          )}
        </div>
      </div>
    </li>
  );
}
