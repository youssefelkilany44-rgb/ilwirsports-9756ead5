import { createFileRoute } from "@tanstack/react-router";
import { Fragment, useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import {
  Download,
  FileText,
  RefreshCcw,
  Loader2,
  ChevronRight,
  ChevronDown,
  Bug,
  Wand2,
} from "lucide-react";

export const Route = createFileRoute("/admin/import-audit")({
  head: () => ({ meta: [{ title: "Import Audit Report · ILWIR" }] }),
  component: ImportAuditPage,
});

const DEFAULT_BATCH = "Initial CSV import (post auth-user remap)";

const AUDIT_TABLES: { table: string; expected: number; conflict: string; notes: string }[] = [
  { table: "sports", expected: 11, conflict: "DO NOTHING", notes: "Reference data" },
  { table: "shipping_rates", expected: 2, conflict: "DO NOTHING", notes: "Reference data" },
  {
    table: "sponsors",
    expected: 1,
    conflict: "DO NOTHING",
    notes: "Logo URL remapped to new bucket",
  },
  { table: "duas", expected: 6, conflict: "DO NOTHING", notes: "Reference data" },
  {
    table: "profiles",
    expected: 1,
    conflict: "DO UPDATE",
    notes: "Merged with handle_new_user row",
  },
  {
    table: "user_roles",
    expected: 2,
    conflict: "DO NOTHING",
    notes: "user + admin (auto-user deduped)",
  },
  { table: "user_sports", expected: 4, conflict: "DO NOTHING", notes: "User-scoped, remapped uid" },
  { table: "carts", expected: 1, conflict: "DO NOTHING", notes: "User-scoped, remapped uid" },
  {
    table: "clubs",
    expected: 1,
    conflict: "DO NOTHING",
    notes: "Owner remapped; trigger created member",
  },
  {
    table: "club_members",
    expected: 1,
    conflict: "DO NOTHING",
    notes: "Auto-created by clubs_after_insert",
  },
  { table: "gallery_albums", expected: 3, conflict: "DO NOTHING", notes: "created_by remapped" },
  { table: "prayer_logs", expected: 5, conflict: "DO NOTHING", notes: "User-scoped, remapped uid" },
  { table: "user_deen_settings", expected: 1, conflict: "DO UPDATE", notes: "Upserted by user_id" },
  {
    table: "dua_bookmarks",
    expected: 1,
    conflict: "DO NOTHING",
    notes: "User-scoped, remapped uid",
  },
  { table: "tournaments", expected: 1, conflict: "DO NOTHING", notes: "created_by remapped" },
  { table: "tournament_teams", expected: 1, conflict: "DO NOTHING", notes: "captain_id remapped" },
  {
    table: "analytics_events",
    expected: 35,
    conflict: "DO NOTHING",
    notes: "Imported after initial pass",
  },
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

function todayISO(offset = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return d.toISOString().slice(0, 10);
}

// Tables where downstream triggers auto-insert extra rows on import
const TRIGGER_CREATES_EXTRA: Record<string, string> = {
  profiles: "handle_new_user (auth signup) creates a profile row",
  user_roles: "handle_new_user assigns the default 'user' role",
  club_members: "clubs_after_insert adds the owner as a member",
  carts: "ensure_cart trigger creates a cart on first activity",
};

function breakdown(row: Row) {
  const expected = row.expected;
  const actual = row.actual ?? 0;
  const isUpsert = row.conflict.includes("DO UPDATE");
  const triggerNote = TRIGGER_CREATES_EXTRA[row.table];
  const delta = actual - expected;
  // imported rows that landed via DO NOTHING (new) or DO UPDATE (merged)
  const imported = expected;
  // positive deltas are most often trigger-created rows
  const triggerCreated = triggerNote && delta > 0 ? Math.min(delta, expected) : 0;
  const upserted = isUpsert ? expected : 0;
  const doNothing = !isUpsert ? expected : 0;
  const unaccounted = actual - imported - triggerCreated;
  return { imported, doNothing, upserted, triggerCreated, unaccounted, triggerNote };
}

// Build the SQL/PostgREST equivalents used to reconcile a table
function debugQueries(row: Row) {
  return [
    {
      label: "Actual row count",
      sql: `select count(*) from public.${row.table};`,
      rest: `GET /rest/v1/${row.table}?select=*  (Prefer: count=exact, head)`,
    },
    {
      label: "Expected baseline",
      sql: `-- expected = ${row.expected} (from imported CSV: ${row.table}.csv)`,
      rest: `Source: AUDIT_TABLES[${row.table}].expected`,
    },
    {
      label: "Drilldown sample",
      sql: `select * from public.${row.table} order by 1 limit 50;`,
      rest: `GET /rest/v1/${row.table}?select=*&limit=50`,
    },
    {
      label: "Latest created_at (batch detection)",
      sql: `select min(created_at), max(created_at) from public.${row.table};`,
      rest: `GET /rest/v1/${row.table}?select=created_at&order=created_at.desc&limit=1`,
    },
  ];
}

function ImportAuditPage() {
  const [rows, setRows] = useState<Row[]>(
    AUDIT_TABLES.map((t) => ({ ...t, actual: null, status: "pending" })),
  );
  const [loading, setLoading] = useState(false);
  const [ranAt, setRanAt] = useState<string | null>(null);

  // Export metadata
  const [batchLabel, setBatchLabel] = useState(DEFAULT_BATCH);
  const [from, setFrom] = useState(todayISO(-30));
  const [to, setTo] = useState(todayISO(1));

  // Drilldown
  const [openTable, setOpenTable] = useState<string | null>(null);
  const [drill, setDrill] = useState<
    Record<string, { loading: boolean; rows: any[]; error?: string }>
  >({});
  const [debugFor, setDebugFor] = useState<string | null>(null);
  const [autoDetecting, setAutoDetecting] = useState(false);
  const [detectedNote, setDetectedNote] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    const next: Row[] = AUDIT_TABLES.map((t) => ({ ...t, actual: null, status: "pending" }));
    setRows(next);
    for (let i = 0; i < AUDIT_TABLES.length; i++) {
      const t = AUDIT_TABLES[i];
      const { count, error } = await supabase
        .from(t.table as any)
        .select("*", { count: "exact", head: true });
      if (error) {
        next[i] = { ...t, actual: null, status: "error", error: error.message };
      } else {
        const actual = count ?? 0;
        next[i] = { ...t, actual, status: actual === t.expected ? "match" : "diff" };
      }
      setRows([...next]);
    }
    setRanAt(new Date().toLocaleString());
    setLoading(false);
  }

  // Probe each imported table for its created_at extremes and pick the
  // tightest window that still contains every row of the latest import burst.
  async function autoDetectBatch() {
    setAutoDetecting(true);
    setDetectedNote(null);
    const results = await Promise.all(
      AUDIT_TABLES.map(async (t) => {
        const { data } = await supabase
          .from(t.table as any)
          .select("created_at")
          .order("created_at", { ascending: false })
          .limit(1);
        const ts = (data as any)?.[0]?.created_at as string | undefined;
        return ts ? new Date(ts).getTime() : null;
      }),
    );
    const stamps = results.filter((x): x is number => !!x).sort((a, b) => b - a);
    if (!stamps.length) {
      setDetectedNote("No created_at timestamps found across imported tables.");
      setAutoDetecting(false);
      return;
    }
    const latest = stamps[0];
    // cluster: include any timestamp within 48h of the latest (covers a multi-day batch)
    const clusterEarliest = stamps.filter((t) => latest - t <= 48 * 3600 * 1000).at(-1)!;
    const fromD = new Date(clusterEarliest - 24 * 3600 * 1000);
    const toD = new Date(latest + 24 * 3600 * 1000);
    setFrom(fromD.toISOString().slice(0, 10));
    setTo(toD.toISOString().slice(0, 10));
    setBatchLabel(
      `Auto-detected batch · ${new Date(clusterEarliest).toLocaleString()} → ${new Date(latest).toLocaleString()}`,
    );
    setDetectedNote(
      `Detected from ${AUDIT_TABLES.length} tables. Latest insert: ${new Date(latest).toLocaleString()}.`,
    );
    setAutoDetecting(false);
  }

  useEffect(() => {
    load();
    autoDetectBatch();
  }, []);

  async function loadDrill(table: string) {
    setDrill((p) => ({ ...p, [table]: { loading: true, rows: [] } }));
    const { data, error } = await supabase
      .from(table as any)
      .select("*")
      .limit(50);
    setDrill((p) => ({
      ...p,
      [table]: { loading: false, rows: (data ?? []) as any[], error: error?.message },
    }));
  }

  function toggleDrill(table: string) {
    if (openTable === table) {
      setOpenTable(null);
      return;
    }
    setOpenTable(table);
    if (!drill[table]) loadDrill(table);
  }

  const totals = useMemo(() => {
    const expected = rows.reduce((s, r) => s + r.expected, 0);
    const actual = rows.reduce((s, r) => s + (r.actual ?? 0), 0);
    const matches = rows.filter((r) => r.status === "match").length;
    const diffs = rows.filter((r) => r.status === "diff");
    const errors = rows.filter((r) => r.status === "error");
    return { expected, actual, matches, diffs, errors };
  }, [rows]);

  function metaHeader(): string[][] {
    return [
      ["Generated at", new Date().toLocaleString()],
      ["Batch label", batchLabel],
      ["Date range", `${from} → ${to}`],
      ["Tables", String(rows.length)],
      ["Matches", String(totals.matches)],
      ["Discrepancies", String(totals.diffs.length)],
      ["Errors", String(totals.errors.length)],
      ["Total expected", String(totals.expected)],
      ["Total actual", String(totals.actual)],
      ["Total delta", String(totals.actual - totals.expected)],
    ];
  }

  function exportCSV() {
    const lines: string[] = [];
    lines.push("# Import Audit Report");
    metaHeader().forEach(([k, v]) => lines.push(`# ${k}: ${csvEscape(v).replace(/^"|"$/g, "")}`));
    lines.push("");
    if (totals.diffs.length || totals.errors.length) {
      lines.push("# Discrepancy summary");
      totals.diffs.forEach((d) =>
        lines.push(
          `#   ${d.table}: expected ${d.expected}, actual ${d.actual}, delta ${(d.actual ?? 0) - d.expected}`,
        ),
      );
      totals.errors.forEach((d) => lines.push(`#   ${d.table}: ERROR ${d.error}`));
      lines.push("");
    }
    lines.push(
      ["Table", "Expected", "Actual", "Delta", "Conflict handling", "Status", "Notes"]
        .map(csvEscape)
        .join(","),
    );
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
      ["TOTAL", totals.expected, totals.actual, totals.actual - totals.expected, "", "", ""]
        .map(csvEscape)
        .join(","),
    );
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `import-audit-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function exportPDF() {
    const win = window.open("", "_blank", "width=900,height=1000");
    if (!win) return;
    const style = `
      <style>
        body { font-family: -apple-system, system-ui, sans-serif; padding: 32px; color: #111; }
        h1 { margin: 0 0 4px; font-size: 22px; }
        h2 { margin: 24px 0 8px; font-size: 14px; text-transform: uppercase; letter-spacing: .12em; color: #555; }
        .sub { color: #555; font-size: 12px; margin-bottom: 16px; }
        .meta { display: grid; grid-template-columns: max-content 1fr; gap: 4px 16px; font-size: 12px; margin-bottom: 16px; }
        .meta dt { color: #666; }
        .meta dd { margin: 0; }
        table { width: 100%; border-collapse: collapse; font-size: 12px; }
        th, td { text-align: left; padding: 6px 8px; border-bottom: 1px solid #ddd; vertical-align: top; }
        th { background: #f5f5f5; font-weight: 600; }
        .ok { color: #047857; font-weight: 600; }
        .diff { color: #b45309; font-weight: 600; }
        .err { color: #b91c1c; font-weight: 600; }
        .num { text-align: right; font-variant-numeric: tabular-nums; }
        tfoot td { font-weight: 600; background: #fafafa; }
        .summary-box { padding: 8px 12px; border: 1px solid #e0c89a; background: #fffaf0; border-radius: 6px; font-size: 12px; margin-bottom: 12px; }
        ul { margin: 4px 0 0; padding-left: 18px; }
      </style>`;
    const meta = metaHeader()
      .map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`)
      .join("");
    const discrepancyBlock =
      totals.diffs.length || totals.errors.length
        ? `<div class="summary-box">
            <strong>Tables that differed:</strong>
            <ul>
              ${totals.diffs
                .map(
                  (d) =>
                    `<li><code>${d.table}</code>: expected ${d.expected}, actual ${d.actual} (delta ${(d.actual ?? 0) - d.expected})</li>`,
                )
                .join("")}
              ${totals.errors
                .map((d) => `<li class="err"><code>${d.table}</code>: ${d.error}</li>`)
                .join("")}
            </ul>
          </div>`
        : `<div class="summary-box ok"><strong>All tables match expected counts.</strong></div>`;
    const body = rows
      .map(
        (r) => `
      <tr>
        <td><code>${r.table}</code></td>
        <td class="num">${r.expected}</td>
        <td class="num">${r.actual ?? "—"}</td>
        <td class="num">${r.actual == null ? "—" : r.actual - r.expected}</td>
        <td>${r.conflict}</td>
        <td class="${r.status === "match" ? "ok" : r.status === "diff" ? "diff" : "err"}">${r.status}</td>
        <td>${r.error ? `${r.notes}<br/><em>${r.error}</em>` : r.notes}</td>
      </tr>`,
      )
      .join("");
    win.document.write(`
      <html><head><title>Import Audit Report</title>${style}</head>
      <body>
        <h1>Import Audit Report</h1>
        <div class="sub">${batchLabel}</div>
        <dl class="meta">${meta}</dl>
        <h2>Discrepancy summary</h2>
        ${discrepancyBlock}
        <h2>Per-table results</h2>
        <table>
          <thead><tr>
            <th>Table</th><th class="num">Expected</th><th class="num">Actual</th>
            <th class="num">Delta</th><th>Conflict handling</th><th>Status</th><th>Notes</th>
          </tr></thead>
          <tbody>${body}</tbody>
          <tfoot><tr>
            <td>TOTAL</td><td class="num">${totals.expected}</td><td class="num">${totals.actual}</td>
            <td class="num">${totals.actual - totals.expected}</td><td></td><td></td><td></td>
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
          <h1 className="mt-1 font-display text-2xl font-bold text-foreground">
            Import Audit Report
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Per-table row counts, conflict handling, and discrepancies vs. the imported CSVs.
            {ranAt && <span className="ml-2 text-muted-foreground">Last run: {ranAt}</span>}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={load}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground hover:bg-card"
          >
            {loading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCcw className="h-3.5 w-3.5" />
            )}
            Re-run
          </button>
          <button
            onClick={autoDetectBatch}
            disabled={autoDetecting}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground hover:bg-card"
            title="Probe each imported table for its latest created_at and prefill the batch range"
          >
            {autoDetecting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Wand2 className="h-3.5 w-3.5" />
            )}
            Auto-detect batch
          </button>
          <button
            onClick={exportCSV}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-foreground hover:bg-emerald-500/20"
          >
            <Download className="h-3.5 w-3.5" /> Export CSV
          </button>
          <button
            onClick={exportPDF}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-foreground hover:bg-emerald-500/20"
          >
            <FileText className="h-3.5 w-3.5" /> Export PDF
          </button>
        </div>
      </header>

      {/* Export metadata controls */}
      <section className="rounded-xl border border-border bg-card p-4 grid gap-3 md:grid-cols-3">
        <div className="md:col-span-1">
          <label className="block text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
            Batch label
          </label>
          <input
            value={batchLabel}
            onChange={(e) => setBatchLabel(e.target.value)}
            className="mt-1 w-full rounded-md border border-border bg-card px-2 py-1.5 text-sm text-foreground"
          />
        </div>
        <div>
          <label className="block text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
            From
          </label>
          <input
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            className="mt-1 w-full rounded-md border border-border bg-card px-2 py-1.5 text-sm text-foreground"
          />
        </div>
        <div>
          <label className="block text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
            To
          </label>
          <input
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            className="mt-1 w-full rounded-md border border-border bg-card px-2 py-1.5 text-sm text-foreground"
          />
        </div>
        {detectedNote && (
          <p className="md:col-span-3 -mt-1 text-[11px] text-emerald-300/70">
            <Wand2 className="mr-1 inline h-3 w-3" />
            {detectedNote}
          </p>
        )}
      </section>

      <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Tables" value={rows.length} />
        <Stat label="Matches" value={totals.matches} tone="ok" />
        <Stat
          label="Discrepancies"
          value={totals.diffs.length}
          tone={totals.diffs.length ? "warn" : "muted"}
        />
        <Stat
          label="Errors"
          value={totals.errors.length}
          tone={totals.errors.length ? "err" : "muted"}
        />
      </section>

      {totals.diffs.length > 0 && (
        <section className="rounded-xl border border-amber-500/30 bg-amber-500/[0.03] p-4">
          <h2 className="text-xs uppercase tracking-[0.2em] text-amber-200/80">
            Discrepancies — click a table to drill in
          </h2>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {totals.diffs.map((d) => (
              <button
                key={d.table}
                onClick={() => toggleDrill(d.table)}
                className="rounded-full border border-amber-400/30 bg-amber-500/10 px-2.5 py-1 text-xs text-amber-100 hover:bg-amber-500/20"
              >
                {d.table}{" "}
                <span className="text-amber-300/80">
                  {(d.actual ?? 0) - d.expected > 0 ? "+" : ""}
                  {(d.actual ?? 0) - d.expected}
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      <section
        data-admin-scroll-region
        role="region"
        aria-label="Import audit table"
        tabIndex={0}
        className="w-full overflow-x-auto rounded-xl border border-border bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
      >
        <table className="min-w-max text-xs">
          <thead className="bg-card text-muted-foreground">
            <tr>
              <th className="w-6"></th>
              <th className="px-3 py-2 text-left font-medium">Table</th>
              <th className="px-3 py-2 text-right font-medium">Expected</th>
              <th className="px-3 py-2 text-right font-medium">Actual</th>
              <th className="px-3 py-2 text-right font-medium">Delta</th>
              <th className="px-3 py-2 text-left font-medium">Conflict</th>
              <th className="px-3 py-2 text-left font-medium">Status</th>
              <th className="px-3 py-2 text-left font-medium">Notes</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const isOpen = openTable === r.table;
              const canDrill = r.status === "diff" || r.status === "match";
              return (
                <Fragment key={r.table}>
                  <tr
                    className={`border-t border-border ${canDrill ? "cursor-pointer hover:bg-emerald-500/[0.03]" : ""}`}
                    onClick={() => canDrill && toggleDrill(r.table)}
                  >
                    <td className="px-2 text-muted-foreground">
                      {canDrill ? (
                        isOpen ? (
                          <ChevronDown className="h-3 w-3" />
                        ) : (
                          <ChevronRight className="h-3 w-3" />
                        )
                      ) : null}
                    </td>
                    <td className="px-3 py-2 font-mono text-foreground">{r.table}</td>
                    <td className="px-3 py-2 text-right text-foreground">{r.expected}</td>
                    <td className="px-3 py-2 text-right text-foreground">
                      {r.actual ?? <Loader2 className="ml-auto h-3 w-3 animate-spin" />}
                    </td>
                    <td
                      className={`px-3 py-2 text-right ${
                        r.actual == null
                          ? "text-muted-foreground"
                          : r.actual - r.expected === 0
                            ? "text-emerald-300"
                            : "text-amber-300"
                      }`}
                    >
                      {r.actual == null ? "—" : r.actual - r.expected}
                    </td>
                    <td className="px-3 py-2 text-muted-foreground">{r.conflict}</td>
                    <td className="px-3 py-2">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] ${
                          r.status === "match"
                            ? "bg-emerald-500/10 text-muted-foreground ring-1 ring-emerald-400/30"
                            : r.status === "diff"
                              ? "bg-amber-500/10 text-amber-200 ring-1 ring-amber-400/30"
                              : r.status === "error"
                                ? "bg-rose-500/10 text-rose-200 ring-1 ring-rose-400/30"
                                : "bg-emerald-900/30 text-muted-foreground"
                        }`}
                      >
                        {r.status}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-muted-foreground">
                      {r.notes}
                      {r.error && <div className="mt-0.5 text-rose-300/80">{r.error}</div>}
                    </td>
                  </tr>
                  {isOpen && (
                    <tr key={r.table + ":drill"} className="bg-card">
                      <td></td>
                      <td colSpan={7} className="px-3 py-3">
                        <Drilldown
                          row={r}
                          state={drill[r.table]}
                          onReload={() => loadDrill(r.table)}
                          debugOpen={debugFor === r.table}
                          onToggleDebug={() => setDebugFor(debugFor === r.table ? null : r.table)}
                        />
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="border-t border-border bg-emerald-950/30">
              <td></td>
              <td className="px-3 py-2 font-semibold text-foreground">TOTAL</td>
              <td className="px-3 py-2 text-right font-semibold text-foreground">
                {totals.expected}
              </td>
              <td className="px-3 py-2 text-right font-semibold text-foreground">
                {totals.actual}
              </td>
              <td className="px-3 py-2 text-right font-semibold text-foreground">
                {totals.actual - totals.expected}
              </td>
              <td colSpan={3} />
            </tr>
          </tfoot>
        </table>
      </section>
    </div>
  );
}

function Drilldown({
  row,
  state,
  onReload,
  debugOpen,
  onToggleDebug,
}: {
  row: Row;
  state?: { loading: boolean; rows: any[]; error?: string };
  onReload: () => void;
  debugOpen: boolean;
  onToggleDebug: () => void;
}) {
  const { table, expected, actual } = row;
  const delta = actual == null ? null : actual - expected;
  const bd = breakdown(row);
  const queries = debugQueries(row);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-[11px] text-muted-foreground">
          <span className="font-mono text-foreground">{table}</span> · expected{" "}
          <strong className="text-foreground">{expected}</strong>, actual{" "}
          <strong className="text-foreground">{actual ?? "—"}</strong>
          {delta != null && delta !== 0 && (
            <span className="ml-2 rounded bg-amber-500/15 px-1.5 py-0.5 text-amber-200">
              delta {delta > 0 ? "+" : ""}
              {delta} {delta > 0 ? "extra row(s)" : "missing row(s)"}
            </span>
          )}
        </div>
        <div className="flex gap-1.5">
          <button
            onClick={onToggleDebug}
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] ${
              debugOpen
                ? "border-sky-400/40 bg-sky-500/15 text-sky-100"
                : "border-border bg-card text-muted-foreground hover:bg-emerald-950/30"
            }`}
          >
            <Bug className="h-3 w-3" /> {debugOpen ? "Hide debug" : "Debug queries"}
          </button>
          <button
            onClick={onReload}
            className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-2 py-0.5 text-[10px] text-muted-foreground hover:bg-emerald-950/30"
          >
            <RefreshCcw className="h-3 w-3" /> Reload sample
          </button>
        </div>
      </div>

      {/* Conflict breakdown */}
      <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
        <BdStat label="Imported (CSV)" value={bd.imported} tone="ok" />
        <BdStat label="DO NOTHING" value={bd.doNothing} />
        <BdStat label="DO UPDATE" value={bd.upserted} tone={bd.upserted ? "ok" : "muted"} />
        <BdStat
          label="Trigger-created"
          value={bd.triggerCreated}
          tone={bd.triggerCreated ? "warn" : "muted"}
          hint={bd.triggerNote}
        />
        <BdStat
          label="Unaccounted"
          value={bd.unaccounted}
          tone={bd.unaccounted === 0 ? "muted" : bd.unaccounted > 0 ? "warn" : "err"}
        />
      </div>

      {debugOpen && (
        <div className="rounded-md border border-sky-400/20 bg-sky-500/[0.04] p-3">
          <div className="mb-2 flex items-center gap-2 text-[10px] uppercase tracking-[0.18em] text-foreground/80">
            <Bug className="h-3 w-3" /> Reconciliation queries used for {table}
          </div>
          <div className="space-y-2">
            {queries.map((q) => (
              <div key={q.label} className="rounded border border-sky-400/10 bg-card p-2">
                <div className="text-[10px] font-semibold text-sky-100">{q.label}</div>
                <pre className="mt-1 overflow-x-auto whitespace-pre-wrap text-[11px] text-foreground/85">
                  {q.sql}
                </pre>
                <div className="mt-1 text-[10px] text-muted-foreground">{q.rest}</div>
              </div>
            ))}
            <div className="text-[10px] text-muted-foreground">
              Counts come from PostgREST <code>HEAD</code> with <code>Prefer: count=exact</code>;
              RLS applies, so the “actual” reflects what the current admin session can see.
            </div>
          </div>
        </div>
      )}

      {!state || state.loading ? (
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="h-3 w-3 animate-spin" /> Loading sample rows…
        </div>
      ) : state.error ? (
        <p className="text-xs text-rose-300">{state.error}</p>
      ) : state.rows.length === 0 ? (
        <p className="text-xs text-muted-foreground">No rows visible.</p>
      ) : (
        <SampleTable rows={state.rows} />
      )}
      <p className="text-[10px] text-muted-foreground">
        Showing up to 50 rows visible to the current admin session. Conflict-handled inserts (DO
        NOTHING / DO UPDATE) typically explain {delta != null && delta < 0 ? "missing" : "extra"}{" "}
        rows — auto-created rows from triggers (e.g. <code>handle_new_user</code>,
        <code> clubs_after_insert</code>) account for most positive deltas.
      </p>
    </div>
  );
}

function BdStat({
  label,
  value,
  tone = "muted",
  hint,
}: {
  label: string;
  value: number;
  tone?: "ok" | "warn" | "err" | "muted";
  hint?: string;
}) {
  const cls =
    tone === "ok"
      ? "text-muted-foreground"
      : tone === "warn"
        ? "text-amber-200"
        : tone === "err"
          ? "text-rose-200"
          : "text-foreground/80";
  return (
    <div className="rounded-md border border-border bg-card px-2 py-1.5" title={hint}>
      <div className="text-[9px] uppercase tracking-[0.16em] text-muted-foreground">{label}</div>
      <div className={`mt-0.5 font-display text-base ${cls}`}>{value}</div>
    </div>
  );
}

function SampleTable({ rows }: { rows: any[] }) {
  const cols = useMemo(() => {
    const keys = new Set<string>();
    rows.forEach((r) => Object.keys(r).forEach((k) => keys.add(k)));
    const ordered = ["id", "user_id", "created_by", "owner_id", "name", "title", "created_at"];
    const arr = [
      ...ordered.filter((k) => keys.has(k)),
      ...Array.from(keys).filter((k) => !ordered.includes(k)),
    ];
    return arr.slice(0, 6);
  }, [rows]);
  return (
    <div className="overflow-x-auto rounded-md border border-border">
      <table className="w-full text-[11px]">
        <thead className="bg-card text-muted-foreground">
          <tr>
            {cols.map((c) => (
              <th key={c} className="px-2 py-1.5 text-left font-medium">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-t border-border">
              {cols.map((c) => {
                const v = r[c];
                const s = v == null ? "—" : typeof v === "object" ? JSON.stringify(v) : String(v);
                return (
                  <td
                    key={c}
                    className="max-w-[18rem] truncate px-2 py-1 font-mono text-foreground/80"
                    title={s}
                  >
                    {s}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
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
      ? "text-muted-foreground"
      : tone === "warn"
        ? "text-amber-200"
        : tone === "err"
          ? "text-rose-200"
          : "text-foreground";
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <div className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground">{label}</div>
      <div className={`mt-1 font-display text-2xl ${cls}`}>{value}</div>
    </div>
  );
}
