import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createSafeChannel } from "@/integrations/supabase/safe-channel";
import { RefreshCw, Activity, Clock, AlertTriangle, ShieldCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";

export interface TelemetryHeaderProps {
  activeMode: "sandbox" | "live";
  scope: string;
  updatedAt?: string | null;
  onRefresh?: () => void;
  isRefreshing?: boolean;
  authorityUnverified?: boolean;
}

export function usePaymentTelemetryCounters(scope: string, propUpdatedAt?: string | null) {
  const qc=useQueryClient();
  useEffect(()=>{
    const refresh=()=>{void qc.invalidateQueries({queryKey:["payment-telemetry-counters",scope]});};
    return createSafeChannel("admin:payment-telemetry",ch=>{
      ch.on("postgres_changes",{event:"*",schema:"public",table:"payments"},refresh);
      ch.on("postgres_changes",{event:"*",schema:"public",table:"orders"},refresh);
    },status=>{if(status==="SUBSCRIBED")refresh();});
  },[qc,scope]);
  return useQuery({
    queryKey: ["payment-telemetry-counters", scope, propUpdatedAt],
    queryFn: async () => {
      const startOfDay = new Date();
      startOfDay.setHours(0, 0, 0, 0);
      const startIso = startOfDay.toISOString();

      let paymentsToday: number | null = null;
      let livePaymentsToday: number | null = null;
      let sandboxPaymentsToday: number | null = null;
      let pendingReview: number | null = null;
      let webhookFailures: number | null = null;

      try {
        const { data: todayRows, count, error } = await supabase
          .from("payments")
          .select("id, orders(payment_mode)", { count: "exact" })
          .gte("created_at", startIso)
          .limit(500);
        if (error) {
          console.warn("[TelemetryHeader] paymentsToday count query note", error.message);
        } else if (typeof count === "number" && Number.isSafeInteger(count) && count >= 0) {
          paymentsToday = count;
          const rows = (todayRows ?? []) as Array<{ orders?: { payment_mode?: string | null } | null }>;
          livePaymentsToday = rows.filter((r) => r.orders?.payment_mode === "live").length;
          sandboxPaymentsToday = rows.filter((r) => r.orders?.payment_mode === "sandbox").length;
        }
      } catch (err) {
        console.warn(
          "[TelemetryHeader] paymentsToday query error",
          err instanceof Error ? err.message : String(err),
        );
      }

      try {
        const { count, error } = await supabase
          .from("payments")
          .select("id", { count: "exact", head: true })
          .eq("status", "pending_review");
        if (error) {
          console.warn("[TelemetryHeader] pendingReview count query note", error.message);
        } else if (typeof count === "number" && Number.isSafeInteger(count) && count >= 0) {
          pendingReview = count;
        }
      } catch (err) {
        console.warn(
          "[TelemetryHeader] pendingReview query error",
          err instanceof Error ? err.message : String(err),
        );
      }

      try {
        const { count, error } = await supabase
          .from("webhook_events")
          .select("id", { count: "exact", head: true })
          .gte("created_at", startIso)
          .or("signature_valid.eq.false,http_status.gte.400");
        if (error) {
          console.warn("[TelemetryHeader] webhookFailures count query note", error.message);
        } else if (typeof count === "number" && Number.isSafeInteger(count) && count >= 0) {
          webhookFailures = count;
        }
      } catch (err) {
        console.warn(
          "[TelemetryHeader] webhookFailures query error",
          err instanceof Error ? err.message : String(err),
        );
      }

      return {
        paymentsToday,
        livePaymentsToday,
        sandboxPaymentsToday,
        pendingReview,
        webhookFailures,
        fetchedAt: Date.now(),
      };
    },
    refetchInterval: false,
    staleTime: 30_000,
    refetchOnWindowFocus: "always",
    refetchOnReconnect: "always",
    throwOnError: false,
    retry: false,
    placeholderData: undefined,
  });
}

export function TelemetryHeader({
  activeMode,
  scope,
  updatedAt,
  onRefresh,
  isRefreshing,
  authorityUnverified = false,
}: TelemetryHeaderProps) {
  const { data, refetch, isFetching, isPlaceholderData } =
    usePaymentTelemetryCounters(scope, updatedAt);
  // Preserve the last successful counters during a background request. An
  // in-flight fetch is not a reason to flash zero/unavailable stats.
  const counters = data && !isPlaceholderData ? data : undefined;
  const lastUpdated = updatedAt ?? (counters?.fetchedAt ? new Date(counters.fetchedAt).toISOString() : null);

  const handleRefresh = () => {
    refetch();
    onRefresh?.();
  };

  const isLive = activeMode === "live";

  return (
    <header className="rounded-2xl border border-border/80 bg-gradient-to-br from-[#0B0E14] via-[#11151D] to-[#0B0E14] p-5 shadow-lg">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <p className="text-[10px] font-semibold uppercase tracking-[0.28em] text-emerald-400">
              Payment Architecture
            </p>
            {authorityUnverified ? (
              <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-xs text-amber-400">
                Reported mode: {activeMode ?? "unknown"}; readiness unverified
              </span>
            ) : isLive ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
                <span className="h-2 w-2 rounded-full bg-emerald-400" />
                [ ACTIVE: LIVE (REAL MONEY) ]
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-amber-400">
                <span className="h-2 w-2 rounded-full bg-amber-400" />
                [ ACTIVE: SANDBOX ]
              </span>
            )}
          </div>
          <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            HitPay Payment Architecture
          </h2>
          <p className="mt-1 max-w-2xl text-xs text-muted-foreground">
            Multi-rail orchestrator for Store, Memberships, Flex League, and Team League. Live money
            only when authorized. Counts below cover all recorded payment modes; not revenue.
          </p>
        </div>

        <div className="flex items-center gap-3 self-start sm:self-auto">
          <div className="flex items-center gap-1 text-[11px] text-muted-foreground">
            <Clock className="h-3.5 w-3.5 text-muted-foreground/70" />
            <span>{lastUpdated ? "Updated " + new Date(lastUpdated).toLocaleTimeString() : "Awaiting update"}</span>
          </div>
          <Button
            variant="outline"
            size="sm"
            className="h-8 gap-1.5 border-border/80 bg-surface-2 text-xs hover:border-emerald-500/40 hover:text-foreground"
            onClick={handleRefresh}
            disabled={isRefreshing || isFetching}
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isRefreshing || isFetching ? "animate-spin motion-reduce:animate-none" : ""}`}
            />
            <span>Refresh</span>
          </Button>
        </div>
      </div>

      {isFetching && !counters ? (
        <p role="status" className="mt-3 text-xs">
          Refreshing payment counts...
        </p>
      ) : !counters ||
        [counters.paymentsToday, counters.pendingReview, counters.webhookFailures].some(
          (n) => n === null,
        ) ? (
        <p role="alert" className="mt-3 text-xs">
          One or more payment counts are unavailable.
        </p>
      ) : null}
      <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="flex items-center justify-between rounded-xl border border-border bg-card/80 p-3.5 shadow-sm">
          <div>
            <p className="text-[11px] font-medium text-muted-foreground">Today's Payments</p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-foreground">
              {counters?.paymentsToday ?? "Unavailable"}
            </p>
            {typeof counters?.livePaymentsToday === "number" && typeof counters?.sandboxPaymentsToday === "number" && (
              <p className="mt-1 flex items-center gap-2 font-mono text-[10px]">
                <span className="text-emerald-400">Live: {counters.livePaymentsToday}</span>
                <span className="text-muted-foreground/50">·</span>
                <span className="text-amber-300">Sandbox: {counters.sandboxPaymentsToday}</span>
              </p>
            )}
          </div>
          <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/10 p-2 text-emerald-400">
            <Activity className="h-5 w-5" />
          </div>
        </div>

        <div className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-[#161B25]/80 p-3.5 shadow-sm">
          <div>
            <p className="text-[11px] font-medium text-muted-foreground">Pending Review</p>
            <p
              className={`mt-1 font-mono text-2xl font-bold tabular-nums ${
                (counters?.pendingReview ?? 0) > 0 ? "text-amber-400" : "text-foreground"
              }`}
            >
              {counters?.pendingReview ?? "Unavailable"}
            </p>
          </div>
          <div
            className={`rounded-lg border p-2 ${
              (counters?.pendingReview ?? 0) > 0
                ? "border-amber-500/30 bg-amber-500/10 text-amber-400"
                : "border-border/60 bg-muted/20 text-muted-foreground"
            }`}
          >
            <ShieldCheck className="h-5 w-5" />
          </div>
        </div>

        <div className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-[#161B25]/80 p-3.5 shadow-sm">
          <div>
            <p className="text-[11px] font-medium text-muted-foreground">Webhook Failures</p>
            <p
              className={`mt-1 font-mono text-2xl font-bold tabular-nums ${
                (counters?.webhookFailures ?? 0) > 0 ? "text-rose-400" : "text-foreground"
              }`}
            >
              {counters?.webhookFailures ?? "Unavailable"}
            </p>
          </div>
          <div
            className={`rounded-lg border p-2 ${
              (counters?.webhookFailures ?? 0) > 0
                ? "border-rose-500/30 bg-rose-500/10 text-rose-400"
                : "border-border/60 bg-muted/20 text-muted-foreground"
            }`}
          >
            <AlertTriangle className="h-5 w-5" />
          </div>
        </div>
      </div>
    </header>
  );
}
