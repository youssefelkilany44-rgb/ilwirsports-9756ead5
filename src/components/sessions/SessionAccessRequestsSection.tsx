import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { Check, X, Loader2, ShieldQuestion, Clock, TrendingUp } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import {
  decideSessionAccessRequest,
  listSessionAccessRequests,
  getSessionAccessStats,
} from "@/lib/sessions.functions";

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

export function SessionAccessRequestsSection({
  sessionId,
}: {
  sessionId: string;
}) {
  const qc = useQueryClient();
  const listFn = useServerFn(listSessionAccessRequests);
  const decideFn = useServerFn(decideSessionAccessRequest);
  const statsFn = useServerFn(getSessionAccessStats);
  const [busyId, setBusyId] = useState<string | null>(null);
  // (realtime INSERT handler below toasts on new pending requests)

  const { data, isLoading } = useQuery({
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
    queryKey: ["session-access-stats", sessionId],
    queryFn: () => statsFn({ data: { session_id: sessionId } }),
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
      )
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [sessionId, qc]);

  const reqs = (data ?? []) as Req[];
  const pending = reqs.filter((r) => r.status === "pending");
  const decided = reqs.filter((r) => r.status !== "pending");

  async function decide(id: string, decision: "approved" | "rejected") {
    setBusyId(id);
    try {
      await decideFn({ data: { request_id: id, decision } });
      toast.success(decision === "approved" ? "Approved" : "Rejected");
      qc.invalidateQueries({ queryKey: ["session-access-requests", sessionId] });
      qc.invalidateQueries({ queryKey: ["session", sessionId] });
    } catch (e: any) {
      toast.error(e.message ?? "Could not update request");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="mt-6 px-5" data-testid="access-requests-section">
      <div className="mb-3 flex items-center gap-2">
        <ShieldQuestion className="h-3.5 w-3.5 text-emerald-glow" />
        <h3 className="text-[10px] font-bold uppercase tracking-[0.3em] text-mist">
          Access requests {pending.length > 0 && `(${pending.length})`}
        </h3>
      </div>
      {stats && stats.total > 0 && (
        <div
          data-testid="access-stats"
          className="mb-3 grid grid-cols-4 gap-2 rounded-2xl border border-border bg-card px-3 py-2.5"
        >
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
      )}
      {isLoading ? (
        <div className="flex items-center gap-2 rounded-2xl border border-border bg-card px-4 py-3 text-mist">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading…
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
            const initial = (r.profiles?.display_name ?? r.profiles?.username ?? "?")[0]?.toUpperCase();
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
                  <div className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-full bg-emerald-core/15 text-[12px] font-bold text-emerald-glow">
                    {r.profiles?.avatar_url ? (
                      <img
                        src={r.profiles.avatar_url}
                        alt=""
                        className="h-10 w-10 rounded-full object-cover"
                      />
                    ) : (
                      initial
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="truncate text-sm font-semibold text-pearl">
                        {name}
                      </p>
                      {username && username !== name && (
                        <span className="truncate text-[11px] text-mist">
                          {username}
                        </span>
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
                        disabled={busyId === r.id}
                        className="grid h-8 w-8 place-items-center rounded-full border border-border text-destructive transition hover:bg-destructive/10 disabled:opacity-50"
                        aria-label="Reject"
                      >
                        <X className="h-4 w-4" />
                      </button>
                      <button
                        data-testid="approve-request"
                        onClick={() => decide(r.id, "approved")}
                        disabled={busyId === r.id}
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
