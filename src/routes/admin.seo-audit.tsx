import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";

export const Route = createFileRoute("/admin/seo-audit")({
  head: () => ({
    meta: [
      { title: "SEO Audit Trend · ILWIR Admin" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: SeoAuditDashboard,
});

interface Point {
  ts: string;
  errors: number;
  warnings: number;
  thin: number;
  structuredDataMisses?: number;
  pages: number;
  sitemapUrls: number;
  canonicalFailures: number;
  robotsFailures: number;
  runUrl?: string | null;
  runId?: string | null;
  commit?: string | null;
}

function toCsv(rows: Point[]): string {
  const cols: (keyof Point)[] = [
    "ts", "errors", "warnings", "thin", "structuredDataMisses",
    "canonicalFailures", "robotsFailures", "pages", "sitemapUrls",
    "runId", "commit", "runUrl",
  ];
  const header = cols.join(",");
  const body = rows
    .map((r) => cols.map((c) => JSON.stringify(r[c] ?? "")).join(","))
    .join("\n");
  return `${header}\n${body}\n`;
}

function downloadCsv(rows: Point[]) {
  const blob = new Blob([toCsv(rows)], { type: "text/csv" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `seo-audit-history-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function SeoAuditDashboard() {
  const [history, setHistory] = useState<Point[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/seo-audit-history.json", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then(setHistory)
      .catch((e) => setError(String(e)));
  }, []);

  const latest = history[history.length - 1];
  const prev = history[history.length - 2];
  const delta = (k: keyof Point) =>
    latest && prev ? Number(latest[k] ?? 0) - Number(prev[k] ?? 0) : 0;

  return (
    <main className="mx-auto max-w-6xl space-y-6 p-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">SEO Audit Trend</h1>
          <p className="text-sm text-muted-foreground">
            Per-run history written by <code>scripts/seo-audit.mjs</code> and uploaded as a CI artifact.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <button
            type="button"
            onClick={() => downloadCsv(history)}
            disabled={!history.length}
            className="rounded-md border bg-card px-3 py-1.5 hover:bg-accent disabled:opacity-50"
          >
            Export CSV
          </button>
          <a
            href="/seo-audit-report.html"
            target="_blank"
            rel="noreferrer"
            className="rounded-md border bg-card px-3 py-1.5 hover:bg-accent"
          >
            Latest HTML report
          </a>
          <a
            href="/seo-audit-report.json"
            target="_blank"
            rel="noreferrer"
            className="rounded-md border bg-card px-3 py-1.5 hover:bg-accent"
          >
            Latest JSON
          </a>
          {latest?.runUrl && (
            <a
              href={latest.runUrl}
              target="_blank"
              rel="noreferrer"
              className="rounded-md border bg-card px-3 py-1.5 hover:bg-accent"
            >
              CI run ↗
            </a>
          )}
        </div>
      </header>

      {error && (
        <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">
          Could not load history: {error}
        </div>
      )}

      {!latest ? (
        <div className="rounded-lg border bg-card p-6 text-sm text-muted-foreground">
          No audit runs recorded yet. Run <code>node scripts/seo-audit.mjs</code> in CI.
        </div>
      ) : (
        <>
          <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <KpiCard label="Errors" value={latest.errors} delta={delta("errors")} invert />
            <KpiCard label="Thin pages" value={latest.thin} delta={delta("thin")} invert />
            <KpiCard
              label="Canonical failures"
              value={latest.canonicalFailures}
              delta={delta("canonicalFailures")}
              invert
            />
            <KpiCard
              label="Robots failures"
              value={latest.robotsFailures}
              delta={delta("robotsFailures")}
              invert
            />
            <KpiCard label="Pages checked" value={latest.pages} delta={delta("pages")} />
            <KpiCard label="Sitemap URLs" value={latest.sitemapUrls} delta={delta("sitemapUrls")} />
            <KpiCard label="Warnings" value={latest.warnings} delta={delta("warnings")} invert />
            <KpiCard label="Runs" value={history.length} delta={0} />
          </section>

          <section className="rounded-lg border bg-card">
            <h2 className="border-b px-4 py-3 text-sm font-semibold">Recent runs</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="p-3 text-left">When</th>
                    <th className="p-3 text-right">Errors</th>
                    <th className="p-3 text-right">Warnings</th>
                    <th className="p-3 text-right">Thin</th>
                    <th className="p-3 text-right">Canonical ✗</th>
                    <th className="p-3 text-right">Robots ✗</th>
                    <th className="p-3 text-right">Pages</th>
                    <th className="p-3 text-right">Sitemap URLs</th>
                    <th className="p-3 text-right">Run</th>
                  </tr>
                </thead>
                <tbody>
                  {[...history].reverse().slice(0, 30).map((p) => (
                    <tr key={p.ts} className="border-t">
                      <td className="p-3 font-mono text-xs">{new Date(p.ts).toLocaleString()}</td>
                      <td className={`p-3 text-right ${p.errors ? "text-destructive" : ""}`}>{p.errors}</td>
                      <td className="p-3 text-right">{p.warnings}</td>
                      <td className={`p-3 text-right ${p.thin ? "text-amber-500" : ""}`}>{p.thin}</td>
                      <td className={`p-3 text-right ${p.canonicalFailures ? "text-destructive" : ""}`}>
                        {p.canonicalFailures}
                      </td>
                      <td className={`p-3 text-right ${p.robotsFailures ? "text-destructive" : ""}`}>
                        {p.robotsFailures}
                      </td>
                      <td className="p-3 text-right">{p.pages}</td>
                      <td className="p-3 text-right">{p.sitemapUrls}</td>
                      <td className="p-3 text-right">
                        {p.runUrl ? (
                          <a href={p.runUrl} target="_blank" rel="noreferrer" className="text-primary hover:underline">
                            #{p.runId ?? "open"}
                          </a>
                        ) : (
                          "—"
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </main>
  );
}

function KpiCard({
  label,
  value,
  delta,
  invert,
}: {
  label: string;
  value: number;
  delta: number;
  invert?: boolean;
}) {
  const good = invert ? delta <= 0 : delta >= 0;
  const sign = delta > 0 ? "+" : "";
  return (
    <div className="rounded-lg border bg-card p-4">
      <div className="text-xs uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className="mt-1 text-2xl font-bold">{value}</div>
      {delta !== 0 && (
        <div className={`text-xs ${good ? "text-emerald-500" : "text-destructive"}`}>
          {sign}
          {delta} vs prev
        </div>
      )}
    </div>
  );
}
