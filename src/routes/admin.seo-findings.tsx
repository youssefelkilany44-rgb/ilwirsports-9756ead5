/**
 * /admin/seo-findings — registry of tracked SEO findings (content/H1/GSC).
 *
 * Lists each finding with status, severity, last checked, evidence link,
 * change summary, and approver. Admins can refresh live signals and export
 * the registry as CSV.
 */
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useCallback, useEffect, useState } from "react";
import {
  listSeoFindings,
  refreshSeoFindings,
  exportSeoFindingsCsv,
  type SeoFinding,
} from "@/lib/seo-findings.functions";

export const Route = createFileRoute("/admin/seo-findings")({
  head: () => ({
    meta: [
      { title: "SEO Findings · ILWIR Admin" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: SeoFindingsAdmin,
});

const severityColor: Record<string, string> = {
  low: "bg-slate-700 text-slate-200",
  mid: "bg-amber-900/60 text-amber-200",
  high: "bg-orange-900/60 text-orange-200",
  critical: "bg-rose-900/60 text-rose-200",
};

const statusColor: Record<string, string> = {
  fixed: "bg-emerald-900/60 text-emerald-200",
  failing: "bg-rose-900/60 text-rose-200",
  pending: "bg-sky-900/60 text-sky-200",
  ignored: "bg-slate-700 text-slate-300",
};

function SeoFindingsAdmin() {
  const list = useServerFn(listSeoFindings);
  const refresh = useServerFn(refreshSeoFindings);
  const exportCsv = useServerFn(exportSeoFindingsCsv);

  const [findings, setFindings] = useState<SeoFinding[]>([]);
  const [updatedAt, setUpdatedAt] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [onlyFailing, setOnlyFailing] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await list();
      setFindings(res.findings);
      setUpdatedAt(res.updated_at);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load findings");
    } finally {
      setLoading(false);
    }
  }, [list]);

  useEffect(() => {
    void load();
  }, [load]);

  const onRefresh = async () => {
    setBusy("refresh");
    setError(null);
    try {
      const res = await refresh();
      setFindings(res.findings);
      setUpdatedAt(res.updated_at);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Refresh failed");
    } finally {
      setBusy(null);
    }
  };

  const onExport = async () => {
    setBusy("export");
    setError(null);
    try {
      const res = await exportCsv({ data: { onlyFailing } });
      const blob = new Blob([res.csv], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = res.filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Export failed");
    } finally {
      setBusy(null);
    }
  };

  const visible = onlyFailing ? findings.filter((f) => f.status === "failing") : findings;

  return (
    <div className="mx-auto max-w-6xl p-6 text-pearl">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">SEO Findings Registry</h1>
          <p className="mt-1 text-sm text-mist">
            Last updated {updatedAt ? new Date(updatedAt).toLocaleString() : "—"} ·{" "}
            {findings.length} tracked · {findings.filter((f) => f.status === "failing").length} failing
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <label className="flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1.5 text-xs">
            <input
              type="checkbox"
              checked={onlyFailing}
              onChange={(e) => setOnlyFailing(e.target.checked)}
            />
            Only failing
          </label>
          <button
            onClick={onRefresh}
            disabled={busy !== null}
            className="rounded-full border border-emerald-700 bg-emerald-900/40 px-4 py-1.5 text-xs font-semibold uppercase tracking-wide text-emerald-200 disabled:opacity-50"
          >
            {busy === "refresh" ? "Refreshing…" : "Refresh & re-check"}
          </button>
          <button
            onClick={onExport}
            disabled={busy !== null || findings.length === 0}
            className="rounded-full border border-border bg-card px-4 py-1.5 text-xs font-semibold uppercase tracking-wide text-pearl disabled:opacity-50"
          >
            {busy === "export" ? "Exporting…" : "Export CSV"}
          </button>
        </div>
      </div>

      {error && (
        <div className="mb-4 rounded-lg border border-rose-700 bg-rose-900/30 px-4 py-2 text-sm text-rose-200">
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-xl border border-border bg-card p-8 text-center text-mist">Loading…</div>
      ) : visible.length === 0 ? (
        <div className="rounded-xl border border-border bg-card p-8 text-center text-mist">
          No findings match this filter.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border bg-card">
          <table className="w-full text-left text-sm">
            <thead className="bg-black/30 text-xs uppercase tracking-wide text-mist">
              <tr>
                <th className="px-3 py-2">Finding</th>
                <th className="px-3 py-2">Category</th>
                <th className="px-3 py-2">Severity</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Last checked</th>
                <th className="px-3 py-2">Evidence</th>
                <th className="px-3 py-2">Change · Approved by</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((f) => (
                <tr key={f.id} className="border-t border-border align-top">
                  <td className="px-3 py-3">
                    <div className="font-semibold">{f.name}</div>
                    <div className="mt-0.5 text-[11px] text-mist">{f.id}</div>
                    {f.source_file && (
                      <div className="mt-0.5 font-mono text-[11px] text-mist">{f.source_file}</div>
                    )}
                  </td>
                  <td className="px-3 py-3 text-xs text-mist">{f.category}</td>
                  <td className="px-3 py-3">
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase ${severityColor[f.severity] ?? ""}`}>
                      {f.severity}
                    </span>
                  </td>
                  <td className="px-3 py-3">
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase ${statusColor[f.status] ?? ""}`}>
                      {f.status}
                    </span>
                  </td>
                  <td className="px-3 py-3 text-xs text-mist">
                    {f.last_checked ? new Date(f.last_checked).toLocaleString() : "—"}
                  </td>
                  <td className="px-3 py-3">
                    <a
                      href={f.evidence_url}
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs text-emerald-300 underline-offset-2 hover:underline"
                    >
                      Open evidence ↗
                    </a>
                  </td>
                  <td className="px-3 py-3 text-xs">
                    <div className="text-pearl">{f.change_summary ?? "—"}</div>
                    {f.approved_by && (
                      <div className="mt-0.5 text-[11px] text-mist">by {f.approved_by}</div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <p className="mt-4 text-[11px] text-mist">
        Source of truth: <code>public/seo-findings.json</code>. Refresh re-checks live signals
        (sitemap, robots) to confirm GSC indexing prerequisites.
      </p>
    </div>
  );
}
