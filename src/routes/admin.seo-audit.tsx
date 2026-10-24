import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useMemo, useState } from "react";
import { exportSeoHistoryCsv } from "@/lib/seo-audit.functions";
import { SeoTabsQuickLinks } from "@/components/admin/SeoTabsQuickLinks";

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

type FailureFilter = "all" | "thin" | "canonical" | "structured";
type StatusFilter = "all" | "pass" | "fail";
type SortKey = "ts" | "errors" | "thin" | "canonicalFailures" | "structuredDataMisses";

function SeoAuditDashboard() {
  const [history, setHistory] = useState<Point[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [failure, setFailure] = useState<FailureFilter>("all");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [sortKey, setSortKey] = useState<SortKey>("ts");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [exporting, setExporting] = useState(false);
  const exportCsv = useServerFn(exportSeoHistoryCsv);

  // Reset to page 1 whenever filters/sort/pageSize change.
  useEffect(() => {
    setPage(1);
  }, [failure, status, sortKey, sortDir, pageSize]);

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

  const visible = useMemo(() => {
    const matchesFailure = (p: Point) =>
      failure === "all" ||
      (failure === "thin" && (p.thin ?? 0) > 0) ||
      (failure === "canonical" && (p.canonicalFailures ?? 0) > 0) ||
      (failure === "structured" && (p.structuredDataMisses ?? 0) > 0);
    const matchesStatus = (p: Point) =>
      status === "all" ||
      (status === "pass" && (p.errors ?? 0) === 0) ||
      (status === "fail" && (p.errors ?? 0) > 0);
    const rows = history.filter((p) => matchesFailure(p) && matchesStatus(p));
    rows.sort((a, b) => {
      const av = sortKey === "ts" ? new Date(a.ts).getTime() : Number(a[sortKey] ?? 0);
      const bv = sortKey === "ts" ? new Date(b.ts).getTime() : Number(b[sortKey] ?? 0);
      return sortDir === "asc" ? av - bv : bv - av;
    });
    return rows;
  }, [history, failure, status, sortKey, sortDir]);

  async function handleExport() {
    setExporting(true);
    try {
      const { csv, filename } = await exportCsv({
        data: { failure, status, sortKey, sortDir },
      });
      const blob = new Blob([csv], { type: "text/csv" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (e) {
      setError(`Export failed: ${String(e)}`);
    } finally {
      setExporting(false);
    }
  }

  return (
    <main className="mx-auto max-w-6xl space-y-6 p-6">
      <SeoTabsQuickLinks current="/admin/seo-audit" />
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">SEO Audit Trend</h1>
          <p className="text-sm text-muted-foreground">
            Per-run history written by <code>scripts/seo-audit.mjs</code> and uploaded as a CI
            artifact.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <button
            type="button"
            onClick={handleExport}
            disabled={!history.length || exporting}
            className="rounded-md border bg-card px-3 py-1.5 hover:bg-accent disabled:opacity-50"
          >
            {exporting ? "Exporting…" : "Export CSV"}
          </button>
          <a
            href="/seo-audit-report.html"
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-md border bg-card px-3 py-1.5 hover:bg-accent"
          >
            Latest HTML report
          </a>
          <a
            href="/seo-audit-report.json"
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-md border bg-card px-3 py-1.5 hover:bg-accent"
          >
            Latest JSON
          </a>
          {latest?.runUrl && (
            <a
              href={latest.runUrl}
              target="_blank"
              rel="noopener noreferrer"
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
            <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
              <h2 className="text-sm font-semibold">Recent runs</h2>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <label className="flex items-center gap-1">
                  Failure
                  <select
                    value={failure}
                    onChange={(e) => setFailure(e.target.value as FailureFilter)}
                    className="rounded border bg-background px-2 py-1"
                  >
                    <option value="all">All</option>
                    <option value="thin">Thin pages</option>
                    <option value="canonical">Canonical</option>
                    <option value="structured">Structured data</option>
                  </select>
                </label>
                <label className="flex items-center gap-1">
                  Status
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as StatusFilter)}
                    className="rounded border bg-background px-2 py-1"
                  >
                    <option value="all">All</option>
                    <option value="pass">Pass</option>
                    <option value="fail">Fail</option>
                  </select>
                </label>
                <label className="flex items-center gap-1">
                  Sort
                  <select
                    value={sortKey}
                    onChange={(e) => setSortKey(e.target.value as SortKey)}
                    className="rounded border bg-background px-2 py-1"
                  >
                    <option value="ts">Date</option>
                    <option value="errors">Errors</option>
                    <option value="thin">Thin</option>
                    <option value="canonicalFailures">Canonical ✗</option>
                    <option value="structuredDataMisses">Structured data ✗</option>
                  </select>
                </label>
                <button
                  type="button"
                  onClick={() => setSortDir((d) => (d === "asc" ? "desc" : "asc"))}
                  className="rounded border bg-background px-2 py-1"
                  aria-label="Toggle sort direction"
                >
                  {sortDir === "asc" ? "↑ Asc" : "↓ Desc"}
                </button>
                <span className="text-muted-foreground">{visible.length} run(s)</span>
              </div>
            </div>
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
                  {visible.slice((page - 1) * pageSize, page * pageSize).map((p) => (
                    <tr key={p.ts} className="border-t">
                      <td className="p-3 font-mono text-xs">{new Date(p.ts).toLocaleString()}</td>
                      <td className={`p-3 text-right ${p.errors ? "text-destructive" : ""}`}>
                        {p.errors}
                      </td>
                      <td className="p-3 text-right">{p.warnings}</td>
                      <td className={`p-3 text-right ${p.thin ? "text-amber-500" : ""}`}>
                        {p.thin}
                      </td>
                      <td
                        className={`p-3 text-right ${p.canonicalFailures ? "text-destructive" : ""}`}
                      >
                        {p.canonicalFailures}
                      </td>
                      <td
                        className={`p-3 text-right ${p.robotsFailures ? "text-destructive" : ""}`}
                      >
                        {p.robotsFailures}
                      </td>
                      <td className="p-3 text-right">{p.pages}</td>
                      <td className="p-3 text-right">{p.sitemapUrls}</td>
                      <td className="p-3 text-right">
                        {p.runUrl ? (
                          <a
                            href={p.runUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-primary hover:underline"
                          >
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
            <Pagination
              page={page}
              pageSize={pageSize}
              total={visible.length}
              onPage={setPage}
              onPageSize={setPageSize}
            />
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

function Pagination({
  page,
  pageSize,
  total,
  onPage,
  onPageSize,
}: {
  page: number;
  pageSize: number;
  total: number;
  onPage: (p: number) => void;
  onPageSize: (n: number) => void;
}) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const current = Math.min(page, totalPages);
  const from = total === 0 ? 0 : (current - 1) * pageSize + 1;
  const to = Math.min(current * pageSize, total);
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-2 text-xs">
      <span className="text-muted-foreground">
        {from}–{to} of {total}
      </span>
      <div className="flex items-center gap-2">
        <label className="flex items-center gap-1">
          Per page
          <select
            value={pageSize}
            onChange={(e) => onPageSize(Number(e.target.value))}
            className="rounded border bg-background px-2 py-1"
          >
            {[10, 25, 50, 100].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          onClick={() => onPage(Math.max(1, current - 1))}
          disabled={current <= 1}
          className="rounded border bg-background px-2 py-1 disabled:opacity-50"
        >
          ‹ Prev
        </button>
        <span className="tabular-nums">
          {current} / {totalPages}
        </span>
        <button
          type="button"
          onClick={() => onPage(Math.min(totalPages, current + 1))}
          disabled={current >= totalPages}
          className="rounded border bg-background px-2 py-1 disabled:opacity-50"
        >
          Next ›
        </button>
      </div>
    </div>
  );
}
