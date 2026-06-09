/**
 * Server-side CSV export for the SEO audit history.
 *
 * Reads the static public/seo-audit-history.json via same-origin fetch,
 * converts to CSV on the server (so very large histories don't have to
 * be serialized through the browser), and returns the CSV as a string.
 *
 * Admin-only: gated by requireSupabaseAuth + admin role check.
 */
import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

interface HistoryPoint {
  ts: string;
  errors?: number;
  warnings?: number;
  thin?: number;
  structuredDataMisses?: number;
  canonicalFailures?: number;
  robotsFailures?: number;
  pages?: number;
  sitemapUrls?: number;
  runId?: string | null;
  commit?: string | null;
  runUrl?: string | null;
}

const COLS = [
  "ts",
  "status",
  "failureType",
  "errors",
  "warnings",
  "thin",
  "structuredDataMisses",
  "canonicalFailures",
  "robotsFailures",
  "pages",
  "sitemapUrls",
  "runId",
  "commit",
  "runUrl",
] as const;

type Row = HistoryPoint & { status: "pass" | "fail"; failureType: string };

function enrich(p: HistoryPoint): Row {
  const types: string[] = [];
  if ((p.thin ?? 0) > 0) types.push("thin");
  if ((p.canonicalFailures ?? 0) > 0) types.push("canonical");
  if ((p.structuredDataMisses ?? 0) > 0) types.push("structured");
  return {
    ...p,
    status: (p.errors ?? 0) > 0 ? "fail" : "pass",
    failureType: types.join("|") || "none",
  };
}

function rowsToCsv(rows: Row[]): string {
  const esc = (v: unknown) => {
    if (v === null || v === undefined) return "";
    const s = String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const header = COLS.join(",");
  const body = rows.map((r) => COLS.map((c) => esc((r as Row)[c])).join(",")).join("\n");
  return `${header}\n${body}\n`;
}

export const exportSeoHistoryCsv = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { userId } = context as { userId: string };

    // Admin-only.
    const { data: roleRows, error } = await supabaseAdmin
      .from("user_roles")
      .select("role")
      .eq("user_id", userId);
    if (error) throw new Error(error.message);
    const isAdmin = (roleRows ?? []).some((r: { role: string }) => r.role === "admin");
    if (!isAdmin) throw new Error("Admin access required");

    const req = getRequest();
    const url = new URL("/seo-audit-history.json", req.url);
    const res = await fetch(url.toString(), { headers: { accept: "application/json" } });
    if (!res.ok) {
      return {
        filename: `seo-audit-history-${new Date().toISOString().slice(0, 10)}.csv`,
        csv: rowsToCsv([]),
        count: 0,
      };
    }
    const history = (await res.json()) as HistoryPoint[];
    return {
      filename: `seo-audit-history-${new Date().toISOString().slice(0, 10)}.csv`,
      csv: rowsToCsv(history),
      count: history.length,
    };
  });
