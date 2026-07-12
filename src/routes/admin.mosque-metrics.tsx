import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { getMosqueMetrics, type MosqueMetricsBucket } from "@/lib/admin-mosque-metrics.functions";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Loader2, RefreshCw } from "lucide-react";

export const Route = createFileRoute("/admin/mosque-metrics")({
  component: MosqueMetricsPage,
  head: () => ({
    meta: [
      { title: "Mosque & Prayer Metrics — Admin" },
      {
        name: "description",
        content: "Latency and cache hit-rate for prayer and nearest mosque lookups.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
});

function fmt(v: number | null) {
  return v == null ? "—" : `${Math.round(v)}ms`;
}

function MosqueMetricsPage() {
  const [hours, setHours] = useState(24);
  const call = useServerFn(getMosqueMetrics);
  const q = useQuery({
    queryKey: ["admin", "mosque-metrics", hours],
    queryFn: () => call({ data: { hours } }),
  });

  return (
    <main className="mx-auto max-w-5xl px-4 py-6 space-y-6">
      <header className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Mosque & Prayer Metrics</h1>
          <p className="text-sm text-muted-foreground">
            Latency and cache-source hit rates from analytics events.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            className="rounded-md border bg-background px-2 py-1 text-sm"
            value={hours}
            onChange={(e) => setHours(Number(e.target.value))}
            aria-label="Time window"
          >
            <option value={1}>Last 1h</option>
            <option value={6}>Last 6h</option>
            <option value={24}>Last 24h</option>
            <option value={168}>Last 7d</option>
            <option value={720}>Last 30d</option>
          </select>
          <Button variant="outline" size="sm" onClick={() => q.refetch()} disabled={q.isFetching}>
            {q.isFetching ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <RefreshCw className="h-4 w-4" />
            )}
          </Button>
        </div>
      </header>

      {q.isLoading ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading…
        </div>
      ) : q.error ? (
        <p className="text-sm text-destructive">
          {(q.error as Error)?.message ?? "Failed to load metrics"}
        </p>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {(q.data?.buckets ?? []).map((b: MosqueMetricsBucket) => {
            const total = Object.values(b.cache_sources).reduce((a, n) => a + n, 0) || 1;
            return (
              <Card key={b.event} className="p-4 space-y-3">
                <div className="flex items-baseline justify-between">
                  <h2 className="font-medium">{b.event}</h2>
                  <span className="text-xs text-muted-foreground">{b.count} events</span>
                </div>
                <dl className="grid grid-cols-2 gap-2 text-sm">
                  <div>
                    <dt className="text-muted-foreground">Render p50</dt>
                    <dd>{fmt(b.p50_render_ms)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Render p95</dt>
                    <dd>{fmt(b.p95_render_ms)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Overpass p50</dt>
                    <dd>{fmt(b.p50_overpass_ms)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Overpass p95</dt>
                    <dd>{fmt(b.p95_overpass_ms)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Errors</dt>
                    <dd>{b.errors}</dd>
                  </div>
                </dl>
                <div>
                  <p className="text-xs font-medium text-muted-foreground mb-1">
                    Cache source / status
                  </p>
                  <div className="space-y-1">
                    {Object.entries(b.cache_sources)
                      .sort((a, c) => c[1] - a[1])
                      .map(([k, v]) => (
                        <div key={k} className="flex items-center gap-2 text-xs">
                          <span className="w-24 truncate">{k}</span>
                          <div className="flex-1 h-2 rounded bg-muted overflow-hidden">
                            <div
                              className="h-full bg-primary"
                              style={{ width: `${(v / total) * 100}%` }}
                            />
                          </div>
                          <span className="w-16 text-right tabular-nums">
                            {v} ({Math.round((v / total) * 100)}%)
                          </span>
                        </div>
                      ))}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </main>
  );
}
