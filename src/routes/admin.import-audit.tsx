import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Download, FileText, RefreshCcw, Loader2 } from "lucide-react";

export const Route = createFileRoute("/admin/import-audit")({
  head: () => ({ meta: [{ title: "Import Audit Report · ILWIR" }] }),
  component: ImportAuditPage,
});

// Tables touched by the CSV import. Expected counts reflect the import that ran.
const AUDIT_TABLES: { table: string; expected: number; conflict: string; notes: string }[] = [
  { table: "sports", expected: 11, conflict: "DO NOTHING", notes: "Reference data" },
  { table: "shipping_rates", expected: 2, conflict: "DO NOTHING", notes: "Reference data" },
  { table: "sponsors", expected: 1, conflict: "DO NOTHING", notes: "Logo URL remapped to new bucket" },
  { table: "duas", expected: 6, conflict: "DO NOTHING", notes: "Reference data" },
  { table: "profiles", expected: 1, conflict: "DO UPDATE", notes: "Merged with handle_new_user row" },
  { table: "user_roles", expected: 2, conflict: "DO NOTHING", notes: "user + admin (auto-user deduped)" },
  { table: "user_sports", expected: 4, conflict: "DO NOTHING", notes: "User-scoped, remapped uid" },
  { table: "carts", expected: 1, conflict: "DO NOTHING", notes: "User-scoped, remapped uid" },
  { table: "clubs", expected: 1, conflict: "DO NOTHING", notes: "Owner remapped; trigger created member" },
  { table: "club_members", expected: 1, conflict: "DO NOTHING", notes: "Auto-created by clubs_after_insert" },
  { table: "gallery_albums", expected: 3, conflict: "DO NOTHING", notes: "created_by remapped" },
  { table: "prayer_logs", expected: 5, conflict: "DO NOTHING", notes: "User-scoped, remapped uid" },
  { table: "user_deen_settings", expected: 1, conflict: "DO UPDATE", notes: "Upserted by user_id" },
  { table: "dua_bookmarks", expected: 1, conflict: "DO NOTHING", notes: "User-scoped, remapped uid" },
  { table: "tournaments", expected: 1, conflict: "DO NOTHING", notes: "created_by remapped" },
  { table: "tournament_teams", expected: 1, conflict: "DO NOTHING", notes: "captain_id remapped" },
  { table: "analytics_events", expected: 35, conflict: "DO NOTHING", notes: "Imported after initial pass" },
];

type Row = (typeof AUDIT_TABLES)[number] & {
  actual: number | null;
  status: "match" | "diff" | "error" | "pending";
  error?: string;
};

function csvEscape(v: any) {
  const s = String(v ?? "");
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function ImportAuditPage() {
  const [rows, setRows] = useState<Row[]>(
    AUDIT_TABLES.map((t) => ({ ...t, actual: null, status: "pending" })),
  );
  const [loading, setLoading] = useState(false);
  const [ranAt, setRanAt] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    const next: Row[] = [];
    for (const t of AUDIT_TABLES) {
      const { count, error } = await supabase
        .from(t.table as any)
        .select("*", { count: "exact", head: true });
      if (error) {
        next.push({ ...t, actual: null, status: "error", error: error.message });
      } else {
        const actual = count ?? 0;
        next.push({
          ...t,
          actual,
          status: actual === t.expected ? "match" : "diff",
        });
      }
      setRows([...next, ...AUDIT_TABLES.slice(next.length).map((x) => ({ ...x, actual: null, status: "pending" as const }))]);
    }
    setRanAt(new Date().toLocaleString());
    setLoading(false);
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const totalExpected = rows.reduce((s, r) => s + r.expected, 0);
  const totalActual = rows.reduce((s, r) => s + (r.actual ?? 0), 0);
  const matches = rows.filter((r) => r.status === "match").length;
  const diffs = rows.filter((r) => r.status === "diff").length;
  const errors = rows.filter((r) => r.status === "error").length;

  function exportCSV() {
    const header = ["Table", "Expected", "Actual", "Delta", "Conflict handling", "Status", "Notes"];
    const lines = [header.map(csvEscape).join(",")];
    for (const r of rows) {
      lines.push(
        [
          r.table,
          r.expected,
          r.actual ?? "",
          r.actual == null ? "" : r.actual - r.expected,
          r.conflict,
          r.status,
          r.error ? `${r.notes} | ERROR: ${r.error}` : r.notes,
        ]
          .map(csvEscape)
          .join(","),
      );
    }
    lines.push(
      ["TOTAL", totalExpected, totalActual, totalActual - totalExpected, "", "", `matches=${matches} diffs=${diffs} errors=${errors}`]
        .map(csvEscape)
        .join(","),
    );
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `import-audit-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function exportPDF() {
    const win = window.open("", "_blank", "width=900,height=1000");
    if (!win) return;
    const style = `
      <style>
        body { font-family: -apple-system, system-ui, sans-serif; padding: 32px; color: #111; }
        h1 { margin: 0 0 4px; font-size: 20px; }
        .sub { color: #555; font-size: 12px; margin-bottom: 20px; }
        table { width: 100%; border-collapse: collapse; font-size: 12px; }
        th, td { text-align: left; padding: 6px 8px; border-bottom: 1px solid #ddd; vertical-align: top; }
        th { background: #f5f5f5; font-weight: 600; }
        .ok { color: #047857; font-weight: 600; }
        .diff { color: #b45309; font-weight: 600; }
        .err { color: #b91c1c; font-weight: 600; }
        .num { text-align: right; font-variant-numeric: tabular-nums; }
        tfoot td { font-weight: 600; background: #fafafa; }
        .summary { display: flex; gap: 24px; margin: 12px 0 24px; font-size: 12px; }
        .summary div { padding: 8px 12px; border: 1px solid #ddd; border-radius: 6px; }
      </style>`;
    const summary = `
      <div class="summary">
        <div>Tables: <strong>${rows.length}</strong></div>
        <div>Matches: <strong class="ok">${matches}</strong></div>
        <div>Discrepancies: <strong class="diff">${diffs}</strong></div>
        <div>Errors: <strong class="err">${errors}</strong></div>
        <div>Total expected: <strong>${totalExpected}</strong></div>
        <div>Total actual: <strong>${totalActual}</strong></div>
      </div>`;
    const body = rows
      .map(
        (r) => `
      <tr>
        <td>${r.table}</td>
        <td class="num">${r.expected}</td>
        <td class="num">${r.actual ?? "—"}</td>
        <td class="num">${r.actual == null ? "—" : r.actual - r.expected}</td>
        <td>${r.conflict}</td>
        <td class="${r.status === "match" ? "ok" : r.status === "diff" ? "diff" : "err"}">${r.status}</td>
        <td>${r.error ? `${r.notes} <br/><em>${r.error}</em>` : r.notes}</td>
      </tr>`,
      )
      .join("");
    win.document.write(`
      <html><head><title>Import Audit Report</title>${style}</head>
      <body>
        <h1>Import Audit Report</h1>
        <div class="sub">Generated ${new Date().toLocaleString()}</div>
        ${summary}
        <table>
          <thead><tr>
            <th>Table</th><th class="num">Expected</th><th class="num">Actual</th>
            <th class="num">Delta</th><th>Conflict handling</th><th>Status</th><th>Notes</th>
          </tr></thead>
          <tbody>${body}</tbody>
          <tfoot><tr>
            <td>TOTAL</td><td class="num">${totalExpected}</td><td class="num">${totalActual}</td>
            <td class="num">${totalActual - totalExpected}</td><td></td><td></td><td></td>
          </tr></tfoot>
        </table>
        <script>setTimeout(() => window.print(), 250);</script>
      </body></html>`);
    win.document.close();
  }

  return (
    <div className="p-6 space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.2em] text-emerald-300/60">
            Migration
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold text-emerald-50">
            Import Audit Report
          </h1>
          <p className="mt-1 text-sm text-emerald-200/50">
            Per-table row counts, conflict handling, and discrepancies vs. the imported CSVs.
            {ranAt && <span className="ml-2 text-emerald-200/40">Last run: {ranAt}</span>}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={load}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-900/50 bg-black/30 px-3 py-1.5 text-xs font-medium text-emerald-100 hover:bg-emerald-950/40"
          >
            {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCcw className="h-3.5 w-3.5" />}
            Re-run
          </button>
          <button
            onClick={exportCSV}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-100 hover:bg-emerald-500/20"
          >
            <Download className="h-3.5 w-3.5" /> Export CSV
          </button>
          <button
            onClick={exportPDF}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-100 hover:bg-emerald-500/20"
          >
            <FileText className="h-3.5 w-3.5" /> Export PDF
          </button>
        </div>
      </header>

      <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Tables" value={rows.length} />
        <Stat label="Matches" value={matches} tone="ok" />
        <Stat label="Discrepancies" value={diffs} tone={diffs ? "warn" : "muted"} />
        <Stat label="Errors" value={errors} tone={errors ? "err" : "muted"} />
      </section>

      <section className="overflow-hidden rounded-xl border border-emerald-900/40 bg-black/30">
        <table className="w-full text-xs">
          <thead className="bg-emerald-950/40 text-emerald-200/60">
            <tr>
              <th className="px-3 py-2 text-left font-medium">Table</th>
              <th className="px-3 py-2 text-right font-medium">Expected</th>
              <th className="px-3 py-2 text-right font-medium">Actual</th>
              <th className="px-3 py-2 text-right font-medium">Delta</th>
              <th className="px-3 py-2 text-left font-medium">Conflict handling</th>
              <th className="px-3 py-2 text-left font-medium">Status</th>
              <th className="px-3 py-2 text-left font-medium">Notes</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.table} className="border-t border-emerald-900/30">
                <td className="px-3 py-2 font-mono text-emerald-50">{r.table}</td>
                <td className="px-3 py-2 text-right text-emerald-100">{r.expected}</td>
                <td className="px-3 py-2 text-right text-emerald-100">
                  {r.actual ?? <Loader2 className="ml-auto h-3 w-3 animate-spin" />}
                </td>
                <td
                  className={`px-3 py-2 text-right ${
                    r.actual == null
                      ? "text-emerald-200/40"
                      : r.actual - r.expected === 0
                        ? "text-emerald-300"
                        : "text-amber-300"
                  }`}
                >
                  {r.actual == null ? "—" : r.actual - r.expected}
                </td>
                <td className="px-3 py-2 text-emerald-200/70">{r.conflict}</td>
                <td className="px-3 py-2">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] ${
                      r.status === "match"
                        ? "bg-emerald-500/10 text-emerald-200 ring-1 ring-emerald-400/30"
                        : r.status === "diff"
                          ? "bg-amber-500/10 text-amber-200 ring-1 ring-amber-400/30"
                          : r.status === "error"
                            ? "bg-rose-500/10 text-rose-200 ring-1 ring-rose-400/30"
                            : "bg-emerald-900/30 text-emerald-200/50"
                    }`}
                  >
                    {r.status}
                  </span>
                </td>
                <td className="px-3 py-2 text-emerald-200/60">
                  {r.notes}
                  {r.error && (
                    <div className="mt-0.5 text-rose-300/80">{r.error}</div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t border-emerald-900/40 bg-emerald-950/30">
              <td className="px-3 py-2 font-semibold text-emerald-100">TOTAL</td>
              <td className="px-3 py-2 text-right font-semibold text-emerald-100">{totalExpected}</td>
              <td className="px-3 py-2 text-right font-semibold text-emerald-100">{totalActual}</td>
              <td className="px-3 py-2 text-right font-semibold text-emerald-100">
                {totalActual - totalExpected}
              </td>
              <td colSpan={3} />
            </tr>
          </tfoot>
        </table>
      </section>
    </div>
  );
}

function Stat({
  label,
  value,
  tone = "muted",
}: {
  label: string;
  value: number;
  tone?: "ok" | "warn" | "err" | "muted";
}) {
  const cls =
    tone === "ok"
      ? "text-emerald-200"
      : tone === "warn"
        ? "text-amber-200"
        : tone === "err"
          ? "text-rose-200"
          : "text-emerald-100";
  return (
    <div className="rounded-xl border border-emerald-900/40 bg-black/30 p-4">
      <div className="text-[10px] uppercase tracking-[0.18em] text-emerald-200/60">
        {label}
      </div>
      <div className={`mt-1 font-display text-2xl ${cls}`}>{value}</div>
    </div>
  );
}
