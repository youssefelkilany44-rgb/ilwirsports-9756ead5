import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getLivePlayerPulse, type PulseEvent } from "@/lib/admin-pulse.functions";
import { Button } from "@/components/ui/button";
import { RefreshCw, Radio, AlertTriangle, FileDown } from "lucide-react";
import { TabGuide } from "@/components/admin/TabGuide";
import { Link } from "@tanstack/react-router";
import { useIsAdmin } from "@/lib/use-is-admin";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";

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
  if (paused) return { label: `Paused · ${Math.round(ageMs / 1000)}s old`, tone: "bg-amber-900/60 text-amber-100" };
  if (ageMs < POLL_MS + 5_000) return { label: "Fresh", tone: "bg-emerald-700/60 text-emerald-50" };
  if (ageMs < POLL_MS * 3) return { label: "Slightly stale", tone: "bg-amber-900/60 text-amber-100" };
  return { label: "Stale — refresh", tone: "bg-red-900/60 text-red-100" };
}


export function LivePlayerPulse({ includeInternalTest, onToggleInternalTest, onOpenPlayer }: Props) {
  const pulseFn = useServerFn(getLivePlayerPulse);
  const [paused, setPaused] = useState(false);
  const isAdmin = useIsAdmin();

  const q = useQuery({
    queryKey: ["admin-live-pulse", includeInternalTest],
    queryFn: () => pulseFn({ data: { includeInternalTest, limit: 80, windowHours: 24 } }),
    refetchInterval: paused ? false : POLL_MS,
    staleTime: 15_000,
  });

  const events = q.data?.events ?? [];
  const summary = q.data?.summary;
  const scopeLabel = summary?.scope === "all_accounts" ? "Including internal & test" : "Real players only";

  // Tick every 5s so the freshness banner re-computes even between polls.
  const [, setTick] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => setTick((n) => n + 1), 5_000);
    return () => window.clearInterval(t);
  }, []);
  const fresh = useMemo(() => freshness(summary?.generatedAt, paused), [summary?.generatedAt, paused, q.dataUpdatedAt]);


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
          <span className={`inline-flex items-center gap-1 rounded px-2 py-0.5 font-medium ${fresh.tone}`}>
            {fresh.label}
          </span>
          {q.isFetching && !q.isLoading && (
            <span className="text-emerald-200/50">Refreshing…</span>
          )}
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
          {isAdmin && summary && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => exportPulseSummaryPdf(summary, scopeLabel, fresh.label)}
              title="Export current Pulse summary to PDF"
            >
              <FileDown className="mr-1 h-3 w-3" /> Export PDF
            </Button>
          )}
        </div>
      </div>

      <SummaryStrip summary={summary} loading={q.isLoading} />

      <div className="rounded-xl border border-emerald-900/40 bg-emerald-950/20">
        <div className="border-b border-emerald-900/40 px-4 py-2 text-xs uppercase tracking-wider text-emerald-200/60">
          Live Player Pulse · last {summary ? Math.round((Date.parse(summary.windowEnd) - Date.parse(summary.windowStart)) / 3600000) : 24}h
        </div>
        {q.isLoading && (
          <div className="px-4 py-6 text-sm text-emerald-200/50">Loading real events…</div>
        )}
        {!q.isLoading && events.length === 0 && (
          <div className="px-4 py-8 text-center text-sm text-emerald-200/60">
            No eligible real-player movement has been recorded in this period.
            <div className="mt-1 text-[11px] text-emerald-200/40">
              Eligible = active auth identity + account_classification = real.
              Internal, Test, Needs classification and orphaned accounts are excluded by default.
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
            <code className="mx-1">profiles.onboarded_at</code> timestamp trigger.
            They are labelled <em>Completion time unavailable for legacy profile</em>
            and never fire a live onboarding-completed event.
          </p>
        )}

      <p className="text-[11px] text-emerald-200/40">
        Source: <code>profiles.onboarded_at / session_participants (first-ever + ongoing) / support_messages (player-authored) / payment_audit_logs / user_suspensions{q.data?.capabilities?.canSeeReports ? " / reports" : ""}</code>.
        Event ids are derived from stable server row ids and timestamps (<code>joined_at</code>, <code>attended_at</code>, <code>onboarded_at</code>, <code>support_messages.id</code>, <code>payment_audit_logs.id</code>) so 30s polling cannot re-emit an unchanged event.
        Freshness: polling every 30 seconds. Realtime disabled — no fake green connection state.
      </p>
    </div>
  );
}

function SummaryStrip({ summary, loading }: { summary?: any; loading: boolean }) {
  const legacyCount = typeof summary?.legacyOnboardedUnknownAt === "number" ? summary.legacyOnboardedUnknownAt : 0;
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
    { key: "active7d", label: "Active 7d", value: summary?.active7d, hint: "presence in last 7 days" },
    { key: "newToday", label: "New today", value: summary?.newToday, hint: "accounts created" },
    { key: "new7d", label: "New 7d", value: summary?.new7d, hint: "accounts created" },
    { key: "onbToday", label: "Onboarded today", value: onbToday, hint: onbHint, emptyLabel: onbEmptyLabel },
    { key: "firstAtt", label: "First attendance today", value: summary?.firstAttendanceToday, hint: "earliest ever per player" },
    { key: "support", label: "Open support", value: summary?.openSupport, hint: "player-initiated threads" },
    { key: "payments", label: "Pending payments", value: summary?.pendingPaymentsAggregate, hint: "aggregate, not a live event" },
    { key: "safety", label: "Safety attention", value: summary?.urgentSafety, hint: "active suspensions + open reports" },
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
            {loading ? "—" : c.value ?? 0}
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

function exportPulseSummaryPdf(summary: any, scopeLabel: string, freshnessLabel: string) {
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const now = new Date();
  doc.setFontSize(16);
  doc.text("ILWIR · Live Player Pulse Summary", 40, 48);
  doc.setFontSize(10);
  doc.setTextColor(90);
  doc.text(`Exported: ${now.toLocaleString()}`, 40, 66);
  doc.text(`Server generatedAt: ${summary?.generatedAt ?? "—"}`, 40, 80);
  doc.text(`Window: ${summary?.windowStart ?? "—"} → ${summary?.windowEnd ?? "—"}`, 40, 94);
  doc.text(`Scope: ${scopeLabel}`, 40, 108);
  doc.text(`Freshness: ${freshnessLabel}`, 40, 122);

  const legacyCount = typeof summary?.legacyOnboardedUnknownAt === "number" ? summary.legacyOnboardedUnknownAt : 0;

  autoTable(doc, {
    startY: 140,
    head: [["Metric", "Value", "Notes"]],
    body: [
      ["Online now (5m)", String(summary?.onlineNow ?? 0), "Presence heartbeat within 5 min"],
      ["Active 7d", String(summary?.active7d ?? 0), "Presence in last 7 days"],
      ["New today", String(summary?.newToday ?? 0), "Accounts created today"],
      ["New 7d", String(summary?.new7d ?? 0), "Accounts created in 7d"],
      [
        "Onboarded today",
        String(summary?.onboardingCompletedToday ?? 0),
        legacyCount > 0 ? LEGACY_ONBOARDED_LABEL + ` (${legacyCount} legacy)` : "profiles.onboarded_at",
      ],
      ["First attendance today", String(summary?.firstAttendanceToday ?? 0), "Earliest ever per player"],
      ["Open support", String(summary?.openSupport ?? 0), "Player-initiated threads"],
      ["Pending payments", String(summary?.pendingPaymentsAggregate ?? 0), "Aggregate, not a live event"],
      ["Safety attention", String(summary?.urgentSafety ?? 0), "Active suspensions + open reports"],
      ["Legacy onboarded (unknown time)", String(legacyCount), LEGACY_ONBOARDED_LABEL],
    ],
    styles: { fontSize: 9 },
    headStyles: { fillColor: [16, 76, 52] },
  });

  doc.setFontSize(8);
  doc.setTextColor(120);
  const y = (doc as any).lastAutoTable?.finalY ?? 200;
  doc.text(
    "Real players only unless scope indicates otherwise. Legacy onboarded profiles predate the profiles.onboarded_at trigger and never fire a live onboarding-completed event.",
    40,
    y + 20,
    { maxWidth: 515 },
  );

  doc.save(`ilwir-live-pulse-${now.toISOString().replace(/[:.]/g, "-")}.pdf`);
}



function PulseRow({ ev, highlight, onOpenPlayer }: { ev: PulseEvent; highlight: boolean; onOpenPlayer: (id: string) => void }) {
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
              <Link to={ev.entity_href as any} className="underline underline-offset-2 hover:text-emerald-200">
                {ev.entity_label || "open"}
              </Link>
            </>
          )}
        </div>
      </div>
    </li>
  );
}
