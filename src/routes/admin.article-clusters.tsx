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
import { toast } from "sonner";

export const Route = createFileRoute("/admin/article-clusters")({
  component: ArticleClustersPage,
  head: () => ({ meta: [{ title: "Article Clusters · ILWIR Admin" }] }),
});

function ArticleClustersPage() {
  const run = useServerFn(batchGenerateArticleClusters);
  const [maxPerSport, setMaxPerSport] = useState(15);
  const mutation = useMutation({
    mutationFn: (dry: boolean) => run({ data: { max_per_sport: maxPerSport, dry_run: dry } }),
    onSuccess: (data, dry) => {
      toast.success(dry ? "Dry run completed" : "Article generation completed");
    },
    onError: (e: any) => {
      toast.error(e?.message ?? "Batch generation failed");
    },
  });

  const report = mutation.data;

  return (
    <div className="container max-w-5xl py-8 space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold">Grounded Article Clusters</h1>
        <p className="text-sm text-muted-foreground">
          Generates draft articles only for sport+city pairs with ≥1 real session AND ≥1 real club.
          Country-only, empty-city, and synthetic paths are blocked. Below-threshold pairs are
          skipped and logged.
        </p>
      </header>

      <Card>
        <CardHeader>
          <CardTitle>Run Manual Batch</CardTitle>
          <p className="text-xs text-amber-500/90 font-medium">
            Manual Trigger Only — No automated background cron is active. Articles are created on demand upon admin dispatch.
          </p>
        </CardHeader>
        <CardContent className="flex items-center gap-3">
          <label className="text-sm flex items-center gap-2">
            Max per sport
            <input
              type="number"
              min={1}
              max={20}
              value={maxPerSport}
              onChange={(e) =>
                setMaxPerSport(Math.max(1, Math.min(20, Number(e.target.value) || 1)))
              }
              className="w-20 rounded border px-2 py-1 bg-background"
            />
          </label>
          <Button
            variant="outline"
            onClick={() => mutation.mutate(true)}
            disabled={mutation.isPending}
          >
            Dry run
          </Button>
          <Button onClick={() => mutation.mutate(false)} disabled={mutation.isPending}>
            {mutation.isPending ? "Running…" : "Generate on demand"}
          </Button>
        </CardContent>
      </Card>

      {mutation.error && (
        <Card>
          <CardContent className="text-sm text-destructive py-4">
            {String((mutation.error as Error).message)}
          </CardContent>
        </Card>
      )}

      {report && (
        <>
          <Card>
            <CardHeader>
              <CardTitle>Summary</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-2 md:grid-cols-3 gap-4 text-sm">
              {Object.entries(report.summary).map(([k, v]) => (
                <div key={k}>
                  <div className="text-muted-foreground capitalize">{k.replace(/_/g, " ")}</div>
                  <div className="text-xl font-semibold">{String(v)}</div>
                </div>
              ))}
            </CardContent>
          </Card>

          {(() => {
            const failed = report.rows.filter((r) => r.reason === "validator_failed");
            if (failed.length === 0) return null;
            // Group by individual error code (errors are comma-joined)
            const byCode = new Map<string, { count: number; samples: string[] }>();
            for (const r of failed) {
              const codes = (r.error ?? "")
                .split(",")
                .map((s) => s.trim())
                .filter(Boolean);
              for (const code of codes) {
                const cur = byCode.get(code) ?? { count: 0, samples: [] };
                cur.count += 1;
                if (cur.samples.length < 3) cur.samples.push(`${r.sport} · ${r.city ?? "—"}`);
                byCode.set(code, cur);
              }
            }
            const sorted = [...byCode.entries()].sort((a, b) => b[1].count - a[1].count);
            return (
              <Card>
                <CardHeader>
                  <CardTitle>Validator blocks ({failed.length})</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2">
                  <p className="text-xs text-muted-foreground">
                    Drafts blocked by <code>validateGroundedDraft</code>. Fix the underlying data
                    gap (real club/session names, internal links, FAQs, author, or JSON-LD) then
                    re-run.
                  </p>
                  <table className="w-full text-sm">
                    <thead className="text-left text-muted-foreground">
                      <tr>
                        <th className="py-2 pr-3">Reason code</th>
                        <th className="py-2 pr-3">Count</th>
                        <th className="py-2 pr-3">Sample hubs</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sorted.map(([code, info]) => (
                        <tr key={code} className="border-t">
                          <td className="py-2 pr-3 font-mono text-xs">{code}</td>
                          <td className="py-2 pr-3">{info.count}</td>
                          <td className="py-2 pr-3 text-xs text-muted-foreground">
                            {info.samples.join(", ")}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </CardContent>
              </Card>
            );
          })()}

          <Card>
            <CardHeader>
              <CardTitle>Per sport+city</CardTitle>
            </CardHeader>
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
                        <span
                          className={
                            r.status === "generated" ? "text-emerald-600" : "text-muted-foreground"
                          }
                        >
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
