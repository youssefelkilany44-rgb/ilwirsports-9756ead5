import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import {
  Check,
  X,
  Loader2,
  ShieldQuestion,
  Clock,
  TrendingUp,
  CheckCheck,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { safeSubscribe, safeRemoveChannel } from "@/integrations/supabase/safe-channel";
import {
  decideSessionAccessRequest,
  decideAllPendingSessionAccessRequests,
  listSessionAccessRequests,
  getSessionAccessStats,
} from "@/lib/sessions.functions";
import { Sparkline } from "@/components/sessions/Sparkline";
import { PlayerChip } from "@/components/identity/PlayerChip";

type Req = {
  id: string;
  user_id: string;
  status: "pending" | "approved" | "rejected" | "cancelled";
  message: string | null;
  created_at: string;
  decided_at?: string | null;
  profiles?: {
    display_name?: string | null;
    username?: string | null;
    avatar_url?: string | null;
  } | null;
};

type RangeKey = "7" | "30" | "all";
const RANGE_OPTIONS: { key: RangeKey; label: string; days: number | null }[] = [
  { key: "7", label: "7d", days: 7 },
  { key: "30", label: "30d", days: 30 },
  { key: "all", label: "All", days: null },
];

function formatRelative(iso: string) {
  const t = new Date(iso).getTime();
  const diff = Date.now() - t;
  const m = Math.round(diff / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.round(h / 24);
  if (d < 7) return `${d}d ago`;
  return new Date(iso).toLocaleDateString();
}

export function SessionAccessRequestsSection({ sessionId }: { sessionId: string }) {
  const qc = useQueryClient();
  const listFn = useServerFn(listSessionAccessRequests);
  const decideFn = useServerFn(decideSessionAccessRequest);
  const decideAllFn = useServerFn(decideAllPendingSessionAccessRequests);
  const statsFn = useServerFn(getSessionAccessStats);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState<"approved" | "rejected" | null>(null);
  const [range, setRange] = useState<RangeKey>("30");
  const rangeDays = RANGE_OPTIONS.find((r) => r.key === range)?.days ?? null;

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["session-access-requests", sessionId],
    queryFn: async () => {
      try {
        const result = await listFn({ data: { session_id: sessionId } });
        return Array.isArray(result) ? result : [];
      } catch {
        return [];
      }
    },
  });

  const { data: stats } = useQuery({
    queryKey: ["session-access-stats", sessionId, rangeDays],
    queryFn: () => statsFn({ data: { session_id: sessionId, range_days: rangeDays } }),
    staleTime: 15_000,
  });

  // Realtime: new pending requests, approvals, cancellations all surface
  // instantly without a manual refresh. Show a toast when a brand-new
  // pending request lands so the host doesn't miss it.
  useEffect(() => {
    const ch = supabase
      .channel(`access-requests:${sessionId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "session_access_requests",
          filter: `session_id=eq.${sessionId}`,
        },
        (payload: any) => {
          if (payload?.new?.status === "pending") {
            toast("New access request", {
              description: "A player asked to join — review below.",
            });
          }
        },
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "session_access_requests",
          filter: `session_id=eq.${sessionId}`,
        },
        () => {
          qc.invalidateQueries({
            queryKey: ["session-access-requests", sessionId],
          });
          qc.invalidateQueries({
            queryKey: ["session-access-stats", sessionId],
          });
        },
      );
    safeSubscribe(ch);
    return () => {
      safeRemoveChannel(ch);
    };
  }, [sessionId, qc]);

  const reqs = (data ?? []) as Req[];
  const pending = reqs.filter((r) => r.status === "pending");
  const decided = reqs.filter((r) => r.status !== "pending");

  async function decide(id: string, decision: "approved" | "rejected") {
    setBusyId(id);
    try {
      await decideFn({ data: { request_id: id, decision } });
      toast.success(decision === "approved" ? "Approved" : "Declined", {
        action: {
          label: "View requests",
          onClick: () => {
            if (typeof window !== "undefined") {
              window.location.assign("/notifications#accessRequests");
            }
          },
        },
      });
      qc.invalidateQueries({ queryKey: ["session-access-requests", sessionId] });
      qc.invalidateQueries({ queryKey: ["session", sessionId] });
    } catch (e: any) {
      toast.error(e.message ?? "Could not update request");
    } finally {
      setBusyId(null);
    }
  }

  async function decideAll(decision: "approved" | "rejected") {
    if (pending.length === 0) return;
    const verb = decision === "approved" ? "Approve" : "Reject";
    if (
      typeof window !== "undefined" &&
      !window.confirm(
        `${verb} all ${pending.length} pending request${pending.length > 1 ? "s" : ""}?`,
      )
    ) {
      return;
    }
    setBulkBusy(decision);
    try {
      const res: any = await decideAllFn({ data: { session_id: sessionId, decision } });
      toast.success(
        decision === "approved"
          ? `Approved ${res?.count ?? pending.length} player${(res?.count ?? pending.length) === 1 ? "" : "s"}`
          : `Declined ${res?.count ?? pending.length} request${(res?.count ?? pending.length) === 1 ? "" : "s"}`,
        {
          action: {
            label: "View requests",
            onClick: () => {
              if (typeof window !== "undefined") {
                window.location.assign("/notifications#accessRequests");
              }
            },
          },
        },
      );
      qc.invalidateQueries({ queryKey: ["session-access-requests", sessionId] });
      qc.invalidateQueries({ queryKey: ["session-access-stats", sessionId] });
      qc.invalidateQueries({ queryKey: ["session", sessionId] });
    } catch (e: any) {
      toast.error(e.message ?? "Bulk update failed");
    } finally {
      setBulkBusy(null);
    }
  }

  const series = (stats as any)?.series as
    | Array<{ day: string; approved_rate: number; drop_off_rate: number }>
    | undefined;
  const approvedSeries = series?.map((s) => s.approved_rate) ?? [];
  const dropOffSeries = series?.map((s) => s.drop_off_rate) ?? [];

  return (
    <section id="access-requests" className="mt-6 px-5" data-testid="access-requests-section">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldQuestion className="h-3.5 w-3.5 text-emerald-glow" />
          <h3 className="text-[10px] font-bold uppercase tracking-[0.3em] text-mist">
            Access requests {pending.length > 0 && `(${pending.length})`}
          </h3>
        </div>
        <div
          role="tablist"
          aria-label="Metrics range"
          className="flex items-center gap-1 rounded-full border border-border bg-card p-0.5"
          data-testid="access-stats-range"
        >
          {RANGE_OPTIONS.map((opt) => {
            const active = range === opt.key;
            return (
              <button
                key={opt.key}
                role="tab"
                aria-selected={active}
                onClick={() => setRange(opt.key)}
                className={
                  "rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.18em] transition " +
                  (active ? "bg-emerald-core/20 text-emerald-glow" : "text-mist hover:text-pearl")
                }
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>
      {stats && stats.total > 0 && (
        <div
          data-testid="access-stats"
          className="mb-3 rounded-2xl border border-border bg-card px-3 py-2.5"
          data-range-days={rangeDays ?? "all"}
        >
          <div className="grid grid-cols-4 gap-2">
            <Stat label="Requests" value={stats.total} />
            <Stat label="Pending" value={stats.pending} accent="gold" />
            <Stat
              label="Approved"
              value={`${Math.round((stats.approved_rate ?? 0) * 100)}%`}
              accent="emerald"
              icon={<TrendingUp className="h-2.5 w-2.5" />}
            />
            <Stat
              label="Drop-off"
              value={`${Math.round((stats.drop_off_rate ?? 0) * 100)}%`}
              accent={stats.drop_off_rate > 0.3 ? "danger" : "mist"}
            />
          </div>
          {series && series.length > 1 && (
            <div className="mt-2.5 grid grid-cols-2 gap-2 border-t border-border/60 pt-2.5">
              <TrendBlock label="Approved rate" values={approvedSeries} tone="emerald" />
              <TrendBlock label="Drop-off rate" values={dropOffSeries} tone="danger" />
            </div>
          )}
        </div>
      )}
      {pending.length > 1 && (
        <div className="mb-3 flex items-center gap-2" data-testid="bulk-actions">
          <button
            data-testid="bulk-approve"
            onClick={() => decideAll("approved")}
            disabled={!!bulkBusy}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full border border-emerald-core/40 bg-emerald-core/15 px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.18em] text-emerald-glow transition hover:bg-emerald-core/25 disabled:opacity-50"
            aria-label={`Approve all ${pending.length} pending requests`}
          >
            {bulkBusy === "approved" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <CheckCheck className="h-3.5 w-3.5" />
            )}
            Approve all ({pending.length})
          </button>
          <button
            data-testid="bulk-reject"
            onClick={() => decideAll("rejected")}
            disabled={!!bulkBusy}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full border border-destructive/40 bg-destructive/10 px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.18em] text-destructive transition hover:bg-destructive/20 disabled:opacity-50"
            aria-label={`Reject all ${pending.length} pending requests`}
          >
            {bulkBusy === "rejected" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <XCircle className="h-3.5 w-3.5" />
            )}
            Reject all
          </button>
        </div>
      )}
      {isLoading ? (
        <div className="flex items-center gap-2 rounded-2xl border border-border bg-card px-4 py-3 text-mist">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading…
        </div>
      ) : error ? (
        <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-100">
          <p className="font-semibold">Couldn't load access requests.</p>
          <p className="mt-1 text-xs opacity-80">{String((error as Error)?.message ?? "Unknown error")}</p>
          <button
            type="button"
            onClick={() => refetch()}
            className="mt-3 rounded-full border border-white/20 px-4 py-1.5 text-xs font-bold uppercase tracking-[0.18em]"
          >
            Try again
          </button>
        </div>
      ) : reqs.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-card/50 px-4 py-3 text-[12px] text-mist">
          No access requests yet.
        </div>
      ) : (
        <ul className="space-y-2">
          {[...pending, ...decided].map((r) => {
            const name =
              r.profiles?.display_name ??
              (r.profiles?.username ? `@${r.profiles.username}` : "Player");
            const username = r.profiles?.username ? `@${r.profiles.username}` : null;
            const initial = (r.profiles?.display_name ??
              r.profiles?.username ??
              "?")[0]?.toUpperCase();
            const decisionLabel =
              r.status === "approved"
                ? "Approved"
                : r.status === "rejected"
                  ? "Declined"
                  : r.status === "cancelled"
                    ? "Withdrawn"
                    : null;
            return (
              <li
                key={r.id}
                data-testid="access-request-row"
                className="rounded-2xl border border-border bg-card px-3 py-2.5"
              >
                <div className="flex items-start gap-3">
                  <PlayerChip
                    slot="avatar"
                    size="md"
                    userId={r.user_id}
                    avatarUrl={r.profiles?.avatar_url}
                    displayName={name}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="truncate text-sm font-semibold text-pearl">{name}</p>
                      {username && username !== name && (
                        <span className="truncate text-[11px] text-mist">{username}</span>
                      )}
                    </div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-mist">
                      <Clock className="h-3 w-3" />
                      <span>{formatRelative(r.created_at)}</span>
                    </div>
                    {r.message && (
                      <p className="mt-1.5 rounded-lg bg-background/60 px-2 py-1 text-[12px] italic text-pearl/90">
                        “{r.message}”
                      </p>
                    )}
                  </div>
                  {r.status === "pending" ? (
                    <div className="flex gap-1.5">
                      <button
                        data-testid="reject-request"
                        onClick={() => decide(r.id, "rejected")}
                        disabled={busyId === r.id || !!bulkBusy}
                        className="grid h-8 w-8 place-items-center rounded-full border border-border text-destructive transition hover:bg-destructive/10 disabled:opacity-50"
                        aria-label="Reject"
                      >
                        <X className="h-4 w-4" />
                      </button>
                      <button
                        data-testid="approve-request"
                        onClick={() => decide(r.id, "approved")}
                        disabled={busyId === r.id || !!bulkBusy}
                        className="grid h-8 w-8 place-items-center rounded-full bg-emerald-core/20 text-emerald-glow transition hover:bg-emerald-core/30 disabled:opacity-50"
                        aria-label="Approve"
                      >
                        {busyId === r.id ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Check className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  ) : null}
                </div>
                {decisionLabel && (
                  <div
                    className={
                      "mt-2 flex items-center justify-between rounded-lg px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.2em] " +
                      (r.status === "approved"
                        ? "bg-emerald-core/15 text-emerald-glow"
                        : r.status === "rejected"
                          ? "bg-destructive/15 text-destructive"
                          : "bg-muted text-mist")
                    }
                  >
                    <span>{decisionLabel}</span>
                    {r.decided_at && (
                      <span className="text-[10px] tracking-[0.18em] opacity-80">
                        {formatRelative(r.decided_at)}
                      </span>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function TrendBlock({
  label,
  values,
  tone,
}: {
  label: string;
  values: number[];
  tone: "emerald" | "danger";
}) {
  const last = values.length > 0 ? values[values.length - 1] : 0;
  const prev = values.length > 1 ? values[values.length - 2] : last;
  const delta = last - prev;
  const cls = tone === "emerald" ? "text-emerald-glow" : "text-destructive";
  return (
    <div className="flex items-center justify-between gap-2 rounded-xl bg-background/40 px-2 py-1.5">
      <div className="min-w-0">
        <p className="text-[9px] font-bold uppercase tracking-[0.2em] text-mist">{label}</p>
        <p className={`text-[11px] font-bold ${cls}`}>
          {Math.round(last * 100)}%
          <span className="ml-1 text-[9px] font-semibold text-mist">
            {delta > 0 ? "↑" : delta < 0 ? "↓" : "•"} {Math.abs(Math.round(delta * 100))}%
          </span>
        </p>
      </div>
      <div className={cls}>
        <Sparkline values={values} width={68} height={22} ariaLabel={`${label} trend`} />
      </div>
    </div>
  );
}

function Stat({
  label,
  value,
  accent = "mist",
  icon,
}: {
  label: string;
  value: number | string;
  accent?: "mist" | "emerald" | "gold" | "danger";
  icon?: React.ReactNode;
}) {
  const tone =
    accent === "emerald"
      ? "text-emerald-glow"
      : accent === "gold"
        ? "text-gold"
        : accent === "danger"
          ? "text-destructive"
          : "text-pearl";
  return (
    <div className="flex flex-col items-center justify-center text-center">
      <span className={`flex items-center gap-1 text-sm font-bold ${tone}`}>
        {icon}
        {value}
      </span>
      <span className="mt-0.5 text-[9px] font-bold uppercase tracking-[0.2em] text-mist">
        {label}
      </span>
    </div>
  );
}
