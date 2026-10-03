import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { ShieldAlert, RefreshCw, Check } from "lucide-react";
import {
  ANOMALY_KINDS,
  listAttendanceAnomalies,
  resolveAttendanceAnomaly,
} from "@/lib/attendance-anomalies.functions";

export const Route = createFileRoute("/admin/attendance-anomalies")({
  head: () => ({
    meta: [
      { title: "Attendance anomalies · ILWIR Admin" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: AdminAttendanceAnomaliesPage,
});

const KIND_LABEL: Record<string, string> = {
  shared_device: "Shared device",
  impossible_travel: "Impossible travel",
  outside_window: "Outside window",
  repeated_rejects: "Repeated rejects",
};

interface AnomalyItem {
  id: string;
  kind: string;
  severity: number;
  user_id: string | null;
  session_id: string | null;
  device_hash: string | null;
  details: Record<string, unknown>;
  created_at: string;
  resolved_at: string | null;
  player: { display_name?: string | null } | null;
  session: { title?: string | null } | null;
}

interface AnomalyList {
  kinds: readonly string[];
  items: AnomalyItem[];
}

function severityTone(severity: number): string {
  if (severity >= 4) return "text-rose-300";
  if (severity >= 3) return "text-amber-300";
  return "text-muted-foreground";
}

function safeError(error: unknown): string {
  const msg = error instanceof Error ? error.message : String(error ?? "");
  if (/forbidden|admin role/i.test(msg)) return "Forbidden: admin role required.";
  if (/permission denied|row-level security/i.test(msg)) return "You do not have access to this list.";
  return msg || "Unable to load anomalies.";
}

export function AdminAttendanceAnomaliesPage() {
  const listFn = useServerFn(listAttendanceAnomalies);
  const resolveFn = useServerFn(resolveAttendanceAnomaly);
  const queryClient = useQueryClient();
  const [kind, setKind] = useState<string>("");
  const [resolvingId, setResolvingId] = useState<string | null>(null);

  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ["admin-attendance-anomalies", kind],
    queryFn: async (): Promise<AnomalyList> =>
      (await listFn({
        data: { kind: kind ? (kind as any) : undefined, limit: 100 },
      })) as AnomalyList,
    staleTime: 0,
    refetchOnWindowFocus: true,
  });

  const items = useMemo<AnomalyItem[]>(() => data?.items ?? [], [data]);

  async function onResolve(id: string) {
    setResolvingId(id);
    try {
      await resolveFn({ data: { id } });
      await queryClient.invalidateQueries({ queryKey: ["admin-attendance-anomalies"] });
      await refetch();
    } finally {
      setResolvingId(null);
    }
  }

  return (
    <div className="p-5 md:p-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.2em] text-emerald-300/60">
            Trust &amp; Safety
          </p>
          <h1 className="mt-1 flex items-center gap-2 font-display text-2xl font-bold text-foreground">
            <ShieldAlert className="h-5 w-5" /> Attendance anomalies
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Automated sweep findings — shared devices, impossible travel, scans outside the window,
            repeated rejects. {items.length} open.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={kind}
            onChange={(e) => setKind(e.target.value)}
            className="rounded-md border border-border bg-card px-2 py-1.5 text-xs text-foreground"
            data-testid="anomaly-kind-filter"
          >
            <option value="">All kinds</option>
            {ANOMALY_KINDS.map((k) => (
              <option key={k} value={k}>
                {KIND_LABEL[k] ?? k}
              </option>
            ))}
          </select>
          <button
            onClick={() => refetch()}
            disabled={isFetching}
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-xs text-foreground hover:border-emerald-400/40"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} /> Refresh
          </button>
        </div>
      </div>

      {error && (
        <p
          role="alert"
          data-testid="anomaly-error"
          className="mt-6 rounded-xl border border-rose-500/30 bg-rose-500/5 p-4 text-sm text-rose-300"
        >
          {safeError(error)}
        </p>
      )}

      {isLoading ? (
        <div className="mt-8 h-40 rounded-xl border border-border bg-emerald-500/[0.02]" />
      ) : (
        <div className="mt-6 overflow-x-auto rounded-2xl border border-border bg-card">
          <table className="min-w-full text-left text-xs text-foreground/80">
            <thead className="bg-emerald-500/[0.04] text-[10px] uppercase tracking-widest text-muted-foreground">
              <tr>
                <th className="px-3 py-2">When</th>
                <th className="px-3 py-2">Kind</th>
                <th className="px-3 py-2">Severity</th>
                <th className="px-3 py-2">Player</th>
                <th className="px-3 py-2">Session</th>
                <th className="px-3 py-2">Details</th>
                <th className="px-3 py-2">Action</th>
              </tr>
            </thead>
            <tbody>
              {items.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    data-testid="anomaly-empty"
                    className="px-3 py-6 text-center text-muted-foreground"
                  >
                    No open anomalies. The sweep found nothing to review.
                  </td>
                </tr>
              ) : (
                items.map((r) => (
                  <tr key={r.id} data-testid="anomaly-row" className="border-t border-border">
                    <td className="whitespace-nowrap px-3 py-2 text-muted-foreground">
                      {new Date(r.created_at).toLocaleString()}
                    </td>
                    <td className="px-3 py-2 font-medium">
                      {KIND_LABEL[r.kind] ?? r.kind}
                    </td>
                    <td className={`px-3 py-2 font-medium ${severityTone(r.severity)}`}>
                      S{r.severity}
                    </td>
                    <td className="px-3 py-2">
                      {r.player?.display_name ?? r.user_id?.slice(0, 8) ?? "—"}
                    </td>
                    <td className="px-3 py-2 text-muted-foreground">
                      {r.session?.title ?? r.session_id?.slice(0, 8) ?? "—"}
                    </td>
                    <td className="px-3 py-2">
                      <code className="text-[10px] text-muted-foreground">
                        {JSON.stringify(r.details)}
                      </code>
                    </td>
                    <td className="px-3 py-2">
                      <button
                        data-testid="anomaly-resolve"
                        onClick={() => onResolve(r.id)}
                        disabled={resolvingId === r.id}
                        className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-2 py-1 text-xs text-foreground hover:border-emerald-400/40 disabled:opacity-40"
                      >
                        <Check className="h-3 w-3" /> Resolve
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
