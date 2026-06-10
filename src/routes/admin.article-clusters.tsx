/**
 * Admin → Grounded Article Clusters
 *
 * Runs the batch generator that respects the grounding threshold
 * (sessions >= 3 OR clubs >= 2 per sport+city) and surfaces the
 * report so admins can see exactly which sport+city combos
 * qualified, generated, or were skipped.
 */
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { batchGenerateArticleClusters } from "@/lib/admin-article-batch.functions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export const Route = createFileRoute("/admin/article-clusters")({
  component: ArticleClustersPage,
  head: () => ({ meta: [{ title: "Article Clusters · ILWIR Admin" }] }),
});

function ArticleClustersPage() {
  const run = useServerFn(batchGenerateArticleClusters);
  const [maxPerSport, setMaxPerSport] = useState(15);
  const mutation = useMutation({
    mutationFn: (dry: boolean) => run({ data: { max_per_sport: maxPerSport, dry_run: dry } }),
  });

  const report = mutation.data;

  return (
    <div className="container max-w-5xl py-8 space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold">Grounded Article Clusters</h1>
        <p className="text-sm text-muted-foreground">
          Generates draft articles only for sport+city pairs with ≥1 real session AND ≥1 real club.
          Country-only, empty-city, and synthetic paths are blocked. Below-threshold pairs are skipped and logged.
        </p>
      </header>

      <Card>
        <CardHeader><CardTitle>Run batch</CardTitle></CardHeader>
        <CardContent className="flex items-center gap-3">
          <label className="text-sm flex items-center gap-2">
            Max per sport
            <input
              type="number" min={1} max={20} value={maxPerSport}
              onChange={(e) => setMaxPerSport(Math.max(1, Math.min(20, Number(e.target.value) || 1)))}
              className="w-20 rounded border px-2 py-1 bg-background"
            />
          </label>
          <Button variant="outline" onClick={() => mutation.mutate(true)} disabled={mutation.isPending}>
            Dry run
          </Button>
          <Button onClick={() => mutation.mutate(false)} disabled={mutation.isPending}>
            {mutation.isPending ? "Running…" : "Generate"}
          </Button>
        </CardContent>
      </Card>

      {mutation.error && (
        <Card><CardContent className="text-sm text-destructive py-4">{String((mutation.error as Error).message)}</CardContent></Card>
      )}

      {report && (
        <>
          <Card>
            <CardHeader><CardTitle>Summary</CardTitle></CardHeader>
            <CardContent className="grid grid-cols-2 md:grid-cols-3 gap-4 text-sm">
              {Object.entries(report.summary).map(([k, v]) => (
                <div key={k}>
                  <div className="text-muted-foreground capitalize">{k.replace(/_/g, " ")}</div>
                  <div className="text-xl font-semibold">{String(v)}</div>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Per sport+city</CardTitle></CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-muted-foreground">
                  <tr>
                    <th className="py-2 pr-3">Sport</th>
                    <th className="py-2 pr-3">City</th>
                    <th className="py-2 pr-3">Country</th>
                    <th className="py-2 pr-3">Sess.</th>
                    <th className="py-2 pr-3">Clubs</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 pr-3">Detail</th>
                  </tr>
                </thead>
                <tbody>
                  {report.rows.map((r, i) => (
                    <tr key={i} className="border-t">
                      <td className="py-2 pr-3 font-medium">{r.sport}</td>
                      <td className="py-2 pr-3">{r.city ?? "—"}</td>
                      <td className="py-2 pr-3">{r.country_code ?? "—"}</td>
                      <td className="py-2 pr-3">{r.sessions}</td>
                      <td className="py-2 pr-3">{r.clubs}</td>
                      <td className="py-2 pr-3">
                        <span className={r.status === "generated" ? "text-emerald-600" : "text-muted-foreground"}>
                          {r.status}
                        </span>
                      </td>
                      <td className="py-2 pr-3 text-xs text-muted-foreground">
                        {r.article_slug ?? r.reason ?? ""} {r.error ? `· ${r.error}` : ""}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
