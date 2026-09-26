/**
 * Shared admin export/recompute helpers so analytics, funnel, and errors
 * all show identical confirmation summaries and CSV output.
 */

export type ExportSummary = {
  label: string;
  rowCount: number;
  from?: string | null;
  to?: string | null;
  filters?: Record<string, string | number | null | undefined>;
  note?: string;
};

export function buildExportSummary(s: ExportSummary): string {
  const lines = [`Export "${s.label}"`, "", `Date range: ${s.from || "—"} → ${s.to || "—"}`];
  if (s.filters) {
    for (const [k, v] of Object.entries(s.filters)) {
      if (v === undefined || v === null || v === "") continue;
      lines.push(`${k}: ${v}`);
    }
  }
  lines.push(`Rows to be written: ${s.rowCount}`);
  lines.push("");
  lines.push(s.note ?? "The on-screen data and this CSV use the SAME filters. Proceed?");
  return lines.join("\n");
}

export function confirmAdminExport(s: ExportSummary): boolean {
  if (typeof window === "undefined") return true;
  return window.confirm(buildExportSummary(s));
}

export function serializeCSV(rows: (string | number)[][]): string {
  const esc = (v: string | number) => {
    const str = String(v ?? "");
    // OWASP's Excel-resistant form: a tab inside a quoted formula-like cell.
    const safe = typeof v === "string" && /^[\s\u0000-\u001f]*[=+\-@＝＋－＠]/u.test(str)
      ? `\t${str}` : str;
    return typeof v === "string" || /[",\n]/.test(safe)
      ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  return rows.map((r) => r.map(esc).join(",")).join("\n");
}

export function downloadCSV(filename: string, rows: (string | number)[][]) {
  const csv = serializeCSV(rows);
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
