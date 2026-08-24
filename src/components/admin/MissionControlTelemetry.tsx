/**
 * MissionControlTelemetry — renders getMissionControlTelemetry output.
 *
 * Honesty contract: every tile is either a REAL number from the server fn or
 * an explicit ERROR state. There is no placeholder, no skeleton-zero, no
 * "coming soon". A failed source shows the failure, never a fake 0.
 */
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";
import {
  getMissionControlTelemetry,
  type TelemetryMetric,
} from "@/lib/admin-analytics.functions";

function MetricTile({ m }: { m: TelemetryMetric }) {
  const hasError = !!m.error;
  return (
    <div
      className={
        "rounded-xl border p-4 " +
        (hasError
          ? "border-amber-500/30 bg-amber-950/10"
          : "border-emerald-500/15 bg-[#04100c]")
      }
      data-testid={`telemetry-${m.id}`}
    >
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[10px] uppercase tracking-wider text-emerald-200/60">
          {m.label}
        </span>
        {hasError && <AlertTriangle className="h-3.5 w-3.5 text-amber-400" aria-label="source error" />}
      </div>
      <div className="mt-1 font-display text-2xl font-bold text-emerald-50">
        {m.value == null ? "—" : m.value.toLocaleString()}
        {m.pct != null && (
          <span className="ml-2 text-sm font-medium text-emerald-300/80">
            {m.pct}%{m.denominator != null ? ` of ${Number(m.denominator).toLocaleString()}` : ""}
          </span>
        )}
      </div>
      <p className="mt-1 text-[11px] leading-snug text-emerald-200/40">{m.detail}</p>
      {hasError && (
        <p className="mt-1 text-[11px] text-amber-300/90" role="alert">
          Source error: {m.error}
        </p>
      )}
    </div>
  );
}

export function MissionControlTelemetry() {
  const fetcher = useServerFn(getMissionControlTelemetry);
  const [rangeKey, setRangeKey] = useState<"7" | "30" | "90">("30");
  const q = useQuery({
    queryKey: ["mission-control-telemetry", rangeKey],
    queryFn: () =>
      fetcher({
        data: {
          from: new Date(Date.now() - Number(rangeKey) * 86_400_000).toISOString().slice(0, 10),
          to: new Date().toISOString().slice(0, 10),
        },
      }),
    staleTime: 60_000,
  });

  const metrics = (q.data as any)?.metrics as TelemetryMetric[] | undefined;

  return (
    <section aria-label="Behavioral telemetry">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-lg font-bold text-emerald-50">Behavioral Telemetry</h2>
          <p className="text-xs text-emerald-200/50">
            Live aggregates — DAU/MAU, onboarding, cart drop-off, RSVP conversion, QR failures,
            flex disputes. No stubs: a missing source shows its error.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={rangeKey}
            onChange={(e) => setRangeKey(e.target.value as typeof rangeKey)}
            aria-label="Telemetry window"
            className="rounded-md border border-emerald-900/50 bg-black/40 px-2 py-1.5 text-xs text-emerald-50"
          >
            <option value="7">Last 7 days</option>
            <option value="30">Last 30 days</option>
            <option value="90">Last 90 days</option>
          </select>
          <button
            onClick={() => q.refetch()}
            disabled={q.isFetching}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-900/50 bg-black/30 px-3 py-2 text-xs text-emerald-100 hover:bg-emerald-950/40"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${q.isFetching ? "animate-spin" : ""}`} /> Refresh
          </button>
        </div>
      </header>

      {q.isError ? (
        <p role="alert" className="mt-4 rounded-lg border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-100">
          Telemetry unavailable: {(q.error as Error)?.message ?? "unknown error"}
        </p>
      ) : !metrics ? (
        <p className="mt-4 text-sm text-emerald-200/50">Loading telemetry…</p>
      ) : (
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {metrics.map((m) => (
            <MetricTile key={m.id} m={m} />
          ))}
        </div>
      )}
    </section>
  );
}
