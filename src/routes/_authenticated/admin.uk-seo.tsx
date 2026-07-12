/**
 * UK SEO dashboard — Google Search Console (en-GB) + competitor monitoring scaffold.
 *
 * Admin-only. Surfaces UK impressions, clicks, CTR and average position
 * per query and per page over a rolling 28-day window.
 */
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Card } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { getGscUkPerformance } from "@/lib/gsc.functions";
import { ExternalLink, TrendingUp, MousePointerClick, Eye, Target, Activity } from "lucide-react";

export const Route = createFileRoute("/_authenticated/admin/uk-seo")({
  component: UkSeoDashboard,
  head: () => ({
    meta: [
      { title: "UK SEO Dashboard — ILWIR Admin" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
});

type Dim = "query" | "page";

const COMPETITORS = [
  { domain: "playfinder.com", label: "Playfinder", focus: "Court booking" },
  { domain: "pitchero.com", label: "Pitchero", focus: "Club websites" },
  { domain: "matchi.se", label: "MATCHi", focus: "Padel/Tennis booking" },
  { domain: "pitchbooking.com", label: "Pitchbooking", focus: "Venue management" },
];

function fmtPct(n: number) {
  return `${(n * 100).toFixed(1)}%`;
}
function fmtPos(n: number) {
  return n ? n.toFixed(1) : "—";
}
function fmtNum(n: number) {
  return n.toLocaleString("en-GB");
}

function PerformanceTable({ dimension }: { dimension: Dim }) {
  const fetchPerf = useServerFn(getGscUkPerformance);
  const [days, setDays] = useState(28);
  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ["gsc-uk", dimension, days],
    queryFn: () => fetchPerf({ data: { days, dimension, rowLimit: 50 } }),
    staleTime: 5 * 60_000,
    retry: false,
  });

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex gap-2">
          {[7, 28, 90].map((d) => (
            <Button
              key={d}
              size="sm"
              variant={days === d ? "default" : "outline"}
              onClick={() => setDays(d)}
            >
              {d}d
            </Button>
          ))}
        </div>
        <Button size="sm" variant="ghost" onClick={() => refetch()} disabled={isFetching}>
          {isFetching ? "Refreshing…" : "Refresh"}
        </Button>
      </div>

      {error ? (
        <Card className="p-6 border-destructive/40 bg-destructive/5">
          <p className="text-sm font-semibold text-destructive">
            Couldn't load Search Console data
          </p>
          <p className="text-xs text-muted-foreground mt-2 break-words">
            {(error as Error).message}
          </p>
          <p className="text-xs text-muted-foreground mt-3">
            If the site isn't verified yet in Search Console for ilwirsports.app, Google may return
            a 403/404. Verification meta tag is already on the root.
          </p>
        </Card>
      ) : null}

      {data ? (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <KpiCard
              icon={<MousePointerClick className="h-4 w-4" />}
              label="UK Clicks"
              value={fmtNum(data.totals.clicks)}
            />
            <KpiCard
              icon={<Eye className="h-4 w-4" />}
              label="UK Impressions"
              value={fmtNum(data.totals.impressions)}
            />
            <KpiCard
              icon={<Target className="h-4 w-4" />}
              label="UK CTR"
              value={fmtPct(data.totals.ctr)}
            />
            <KpiCard
              icon={<TrendingUp className="h-4 w-4" />}
              label="Avg Position"
              value={fmtPos(data.totals.avgPosition)}
            />
          </div>

          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/30 text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3 text-left font-medium">
                      {dimension === "query" ? "Query" : "Page"}
                    </th>
                    <th className="px-4 py-3 text-right font-medium">Clicks</th>
                    <th className="px-4 py-3 text-right font-medium">Impressions</th>
                    <th className="px-4 py-3 text-right font-medium">CTR</th>
                    <th className="px-4 py-3 text-right font-medium">Position</th>
                  </tr>
                </thead>
                <tbody>
                  {data.rows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="px-4 py-8 text-center text-muted-foreground text-sm"
                      >
                        No UK impressions in this window yet — site is still being indexed.
                      </td>
                    </tr>
                  ) : (
                    data.rows.map((r, i) => (
                      <tr key={i} className="border-t border-border/50 hover:bg-muted/20">
                        <td className="px-4 py-2 max-w-md">
                          {dimension === "page" ? (
                            <a
                              href={r.keys[0]}
                              target="_blank"
                              rel="noreferrer"
                              className="text-primary hover:underline inline-flex items-center gap-1 break-all"
                            >
                              {r.keys[0].replace("https://ilwirsports.app", "")}
                              <ExternalLink className="h-3 w-3 shrink-0" />
                            </a>
                          ) : (
                            <span className="break-words">{r.keys[0]}</span>
                          )}
                        </td>
                        <td className="px-4 py-2 text-right tabular-nums">{fmtNum(r.clicks)}</td>
                        <td className="px-4 py-2 text-right tabular-nums">
                          {fmtNum(r.impressions)}
                        </td>
                        <td className="px-4 py-2 text-right tabular-nums">{fmtPct(r.ctr)}</td>
                        <td className="px-4 py-2 text-right tabular-nums">{fmtPos(r.position)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Card>
          <p className="text-xs text-muted-foreground">
            Source: Google Search Console · Country = United Kingdom · {data.range.startDate} →{" "}
            {data.range.endDate}
          </p>
        </>
      ) : isLoading ? (
        <Card className="p-8 text-center text-sm text-muted-foreground">
          Loading UK Search Console data…
        </Card>
      ) : null}
    </div>
  );
}

function KpiCard({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <Card className="p-4">
      <div className="flex items-center gap-2 text-xs uppercase tracking-wide text-muted-foreground">
        {icon} {label}
      </div>
      <div className="mt-2 text-2xl font-semibold tabular-nums">{value}</div>
    </Card>
  );
}

function CompetitorPanel() {
  return (
    <Card className="p-6 space-y-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 className="text-base font-semibold flex items-center gap-2">
            <Activity className="h-4 w-4" /> UK Competitor Monitoring
          </h3>
          <p className="text-sm text-muted-foreground mt-1">
            Tracks ranking deltas vs the UK sports-booking landscape. Connect Semrush to enable
            daily rank tracking + alerts on major position changes.
          </p>
        </div>
        <Badge variant="outline" className="shrink-0">
          Awaiting Semrush
        </Badge>
      </div>
      <div className="grid sm:grid-cols-2 gap-2">
        {COMPETITORS.map((c) => (
          <div
            key={c.domain}
            className="flex items-center justify-between rounded-md border border-border/60 px-3 py-2"
          >
            <div>
              <div className="text-sm font-medium">{c.label}</div>
              <div className="text-xs text-muted-foreground">{c.focus}</div>
            </div>
            <a
              href={`https://${c.domain}`}
              target="_blank"
              rel="noreferrer"
              className="text-xs text-primary hover:underline inline-flex items-center gap-1"
            >
              {c.domain} <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        ))}
      </div>
      <div className="text-xs text-muted-foreground border-t border-border/40 pt-3">
        Once the Semrush connector is linked, this panel will surface daily Position Tracking deltas
        (visibility, position changes ≥ 3, new keyword wins/losses) for ILWIR vs the four
        competitors above, scoped to <code>uk</code> database.
      </div>
    </Card>
  );
}

function UkSeoDashboard() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-8 space-y-6">
      <header className="space-y-1">
        <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-muted-foreground">
          ILWIR Admin · SEO
        </p>
        <h1 className="text-2xl font-bold">UK SEO Dashboard</h1>
        <p className="text-sm text-muted-foreground">
          Google Search Console performance for <strong>ilwirsports.app</strong>, filtered to the
          United Kingdom.
        </p>
      </header>

      <Tabs defaultValue="query">
        <TabsList>
          <TabsTrigger value="query">Top Queries</TabsTrigger>
          <TabsTrigger value="page">Top Pages</TabsTrigger>
          <TabsTrigger value="competitors">Competitors</TabsTrigger>
        </TabsList>
        <TabsContent value="query" className="mt-4">
          <PerformanceTable dimension="query" />
        </TabsContent>
        <TabsContent value="page" className="mt-4">
          <PerformanceTable dimension="page" />
        </TabsContent>
        <TabsContent value="competitors" className="mt-4">
          <CompetitorPanel />
        </TabsContent>
      </Tabs>
    </div>
  );
}
