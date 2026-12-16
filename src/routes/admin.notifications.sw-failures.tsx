/**
 * Admin dashboard for Service Worker / FCM push registration failures.
 * Part F of the notification pass. Reads from public.fcm_sw_failures which
 * grants admins full SELECT via has_role. Every row includes the platform,
 * failing stage, error code, and SW state so support can triage push issues
 * (especially on Android PWA where the SW is often still 'installing' at
 * getToken() time).
 */
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, AlertTriangle, RefreshCw, Download } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { csvCell, csvRow } from "@/lib/csv";

export const Route = createFileRoute("/admin/notifications/sw-failures")({
  head: () => ({ meta: [{ title: "Push SW Failures · ILWIR Admin" }] }),
  component: SwFailuresPage,
});

type FailureRow = {
  id: string;
  user_id: string | null;
  platform: string;
  user_agent: string | null;
  stage: string;
  error_code: string | null;
  error_message: string | null;
  sw_state: string | null;
  retry_count: number;
  created_at: string;
};

function SwFailuresPage() {
  const [stageFilter, setStageFilter] = useState<string>("all");

  const { data, isLoading, refetch, isRefetching } = useQuery({
    queryKey: ["admin", "fcm_sw_failures", stageFilter],
    queryFn: async (): Promise<FailureRow[]> => {
      let q = supabase
        .from("fcm_sw_failures")
        .select(
          "id,user_id,platform,user_agent,stage,error_code,error_message,sw_state,retry_count,created_at",
        )
        .order("created_at", { ascending: false })
        .limit(500);
      if (stageFilter !== "all") q = q.eq("stage", stageFilter);
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []) as FailureRow[];
    },
  });

  const stages = useMemo(() => {
    const set = new Set<string>();
    (data ?? []).forEach((r) => set.add(r.stage));
    return Array.from(set).sort();
  }, [data]);

  const stats = useMemo(() => {
    const rows = data ?? [];
    const byStage = new Map<string, number>();
    for (const r of rows) byStage.set(r.stage, (byStage.get(r.stage) ?? 0) + 1);
    return { total: rows.length, byStage: Array.from(byStage.entries()) };
  }, [data]);

  const exportCsv = () => {
    const rows = data ?? [];
    const header =
      "created_at,platform,stage,error_code,sw_state,retry_count,user_id,error_message\n";
    // csvRow neutralises formula-leading error messages as well as quoting them:
    // anyone can write one into fcm_sw_failures and an admin downloads this file.
    const body = rows
      .map((r) =>
        csvRow([
          r.created_at,
          r.platform,
          r.stage,
          r.error_code ?? "",
          r.sw_state ?? "",
          r.retry_count,
          r.user_id ?? "",
          r.error_message ?? "",
        ]),
      )
      .join("\n");
    const blob = new Blob([header + body], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `fcm-sw-failures-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mx-auto max-w-6xl p-4 space-y-4">
      <div className="flex items-center gap-2">
        <Link
          to="/admin/notifications"
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ChevronLeft className="h-4 w-4" /> Back to Notifications
        </Link>
      </div>

      <header className="space-y-1">
        <h1 className="text-2xl font-semibold flex items-center gap-2">
          <AlertTriangle className="h-6 w-6 text-amber-500" />
          Push SW failures
        </h1>
        <p className="text-sm text-muted-foreground">
          Service Worker & FCM registration failures logged from user devices. Use this to diagnose
          Android PWA push issues where the SW isn't active at getToken() time.
        </p>
      </header>

      <div className="flex flex-wrap items-center gap-2">
        <select
          value={stageFilter}
          onChange={(e) => setStageFilter(e.target.value)}
          className="rounded-md border bg-background px-3 py-1.5 text-sm"
        >
          <option value="all">All stages ({stats.total})</option>
          {stages.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <button
          onClick={() => refetch()}
          disabled={isRefetching}
          className="inline-flex items-center gap-1 rounded-md border bg-background px-3 py-1.5 text-sm hover:bg-muted"
        >
          <RefreshCw className={`h-4 w-4 ${isRefetching ? "animate-spin" : ""}`} /> Refresh
        </button>
        <button
          onClick={exportCsv}
          disabled={!data?.length}
          className="inline-flex items-center gap-1 rounded-md border bg-background px-3 py-1.5 text-sm hover:bg-muted disabled:opacity-50"
        >
          <Download className="h-4 w-4" /> Export CSV
        </button>
      </div>

      {stats.byStage.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {stats.byStage.map(([stage, count]) => (
            <span key={stage} className="rounded-md bg-muted px-2 py-0.5 text-xs">
              {stage}: <strong>{count}</strong>
            </span>
          ))}
        </div>
      )}

      <div className="rounded-lg border overflow-hidden">
        {isLoading ? (
          <div className="p-6 text-sm text-muted-foreground">Loading…</div>
        ) : !data?.length ? (
          <div className="p-6 text-sm text-muted-foreground">
            No SW failures logged in the last window. 🎉
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="p-2 text-left">When</th>
                  <th className="p-2 text-left">Stage</th>
                  <th className="p-2 text-left">Error</th>
                  <th className="p-2 text-left">SW state</th>
                  <th className="p-2 text-left">Retry</th>
                  <th className="p-2 text-left">User</th>
                  <th className="p-2 text-left">UA</th>
                </tr>
              </thead>
              <tbody>
                {data.map((r) => (
                  <tr key={r.id} className="border-t align-top">
                    <td className="p-2 whitespace-nowrap">
                      {new Date(r.created_at).toLocaleString()}
                    </td>
                    <td className="p-2 whitespace-nowrap font-mono text-xs">{r.stage}</td>
                    <td className="p-2">
                      <div className="font-mono text-xs">{r.error_code ?? "—"}</div>
                      <div className="text-xs text-muted-foreground line-clamp-2 max-w-md">
                        {r.error_message ?? "—"}
                      </div>
                    </td>
                    <td className="p-2 whitespace-nowrap text-xs">{r.sw_state ?? "—"}</td>
                    <td className="p-2">{r.retry_count}</td>
                    <td className="p-2 font-mono text-xs">{r.user_id?.slice(0, 8) ?? "anon"}</td>
                    <td className="p-2 text-xs text-muted-foreground line-clamp-1 max-w-xs">
                      {r.user_agent ?? "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

