import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2, XCircle, RefreshCw, ShieldAlert, Copy } from "lucide-react";
import { toast } from "sonner";
import { useStaffLens } from "@/hooks/use-staff-lens";
import { getHomeFeedDiagnostics } from "@/lib/home-feed-diagnostics.functions";
import { Button } from "@/components/ui/button";

/**
 * Admin-only diagnostics panel for the Home tab carousels.
 * Reports per-table success or the exact permission/RLS error so future
 * "empty carousel" regressions surface at a glance.
 */
export function HomeFeedDiagnosticsPanel() {
  const { isAdmin } = useStaffLens();
  const run = useServerFn(getHomeFeedDiagnostics);
  const q = useQuery({
    queryKey: ["home-feed-diagnostics"],
    queryFn: () => run(),
    enabled: !!isAdmin,
    // Short-lived cache: dedupe rapid re-renders and tab focus refetches
    // (repeated per-table probes are expensive) while still surfacing
    // regressions within a couple of minutes.
    staleTime: 120_000,
    gcTime: 300_000,
    refetchOnWindowFocus: false,
    refetchOnMount: false,
    retry: false,
  });

  if (!isAdmin) return null;

  const rows = q.data?.rows ?? [];

  return (
    <section className="rounded-2xl border border-amber-500/20 bg-amber-500/5 p-4 text-sm">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-medium text-amber-200">
          <ShieldAlert className="h-4 w-4" />
          Home feed diagnostics (admin)
        </div>
        <Button variant="ghost" size="sm" onClick={() => q.refetch()} disabled={q.isFetching}>
          <RefreshCw className={`h-3.5 w-3.5 ${q.isFetching ? "animate-spin" : ""}`} />
        </Button>
      </div>

      {q.isLoading ? (
        <p className="mt-2 text-muted-foreground">Running probes…</p>
      ) : q.error ? (
        <p className="mt-2 text-destructive">{(q.error as Error).message}</p>
      ) : (
        <ul className="mt-3 grid gap-1.5">
          {rows.map((r) => (
            <li
              key={r.table}
              className="flex items-start justify-between gap-3 rounded-lg bg-background/40 px-3 py-2"
            >
              <div className="flex items-center gap-2">
                {r.ok ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                ) : (
                  <XCircle className="h-4 w-4 text-destructive" />
                )}
                <span className="font-mono">{r.table}</span>
              </div>
              <div className="flex items-center gap-2 text-right text-xs text-muted-foreground">
                <span className="tabular-nums">{r.latencyMs}ms</span>
                {r.ok ? (
                  <span>
                    · {r.count} row{r.count === 1 ? "" : "s"}
                  </span>
                ) : (
                  <>
                    <span
                      className="max-w-[220px] truncate text-destructive"
                      title={r.message ?? ""}
                    >
                      · {r.code ? `${r.code}: ` : ""}
                      {r.message ?? "failed"}
                    </span>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-6 w-6"
                      onClick={async () => {
                        const text = `${r.table} ${r.code ?? ""} ${r.message ?? ""}`.trim();
                        try {
                          await navigator.clipboard.writeText(text);
                          toast.success("Error copied");
                        } catch {
                          toast.error("Copy failed");
                        }
                      }}
                      aria-label={`Copy ${r.table} error`}
                    >
                      <Copy className="h-3 w-3" />
                    </Button>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
