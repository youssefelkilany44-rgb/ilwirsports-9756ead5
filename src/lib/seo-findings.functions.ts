/**
 * Admin SEO findings registry.
 *
 * Reads the static public/seo-findings.json manifest, optionally re-checks
 * live signals (sitemap availability, GSC connection) on refresh, and
 * exposes admin-gated server functions for listing and CSV export.
 */
import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

export type FindingStatus = "fixed" | "failing" | "pending" | "ignored";
export type FindingSeverity = "low" | "mid" | "high" | "critical";

export interface SeoFinding {
  id: string;
  category: string;
  name: string;
  severity: FindingSeverity;
  status: FindingStatus;
  last_checked: string;
  evidence_url: string;
  source_file?: string;
  change_summary?: string;
  approved_by?: string;
  history?: { ts: string; from: string; to: string; by: string }[];
}

interface Manifest {
  updated_at: string;
  findings: SeoFinding[];
}

async function loadManifest(): Promise<Manifest> {
  const req = getRequest();
  const url = new URL("/seo-findings.json", req.url);
  const res = await fetch(url.toString(), { headers: { accept: "application/json" } });
  if (!res.ok) return { updated_at: new Date(0).toISOString(), findings: [] };
  return (await res.json()) as Manifest;
}

async function assertAdmin(userId: string) {
  const { data, error } = await supabaseAdmin
    .from("user_roles")
    .select("role")
    .eq("user_id", userId);
  if (error) throw new Error(error.message);
  if (!(data ?? []).some((r: { role: string }) => r.role === "admin")) {
    throw new Error("Admin access required");
  }
}

async function liveCheck(findings: SeoFinding[]): Promise<SeoFinding[]> {
  const req = getRequest();
  const origin = new URL(req.url).origin;
  const now = new Date().toISOString();
  const checks = await Promise.allSettled([
    fetch(`${origin}/sitemap.xml`, { method: "HEAD" }),
    fetch(`${origin}/robots.txt`, { method: "HEAD" }),
  ]);
  const sitemapOk = checks[0].status === "fulfilled" && checks[0].value.ok;
  const robotsOk = checks[1].status === "fulfilled" && checks[1].value.ok;
  return findings.map((f) => {
    if (f.id === "gsc:setup") {
      return {
        ...f,
        last_checked: now,
        status: sitemapOk && robotsOk ? f.status : "failing",
      };
    }
    return { ...f, last_checked: now };
  });
}

export const listSeoFindings = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { userId } = context as { userId: string };
    await assertAdmin(userId);
    const m = await loadManifest();
    return { updated_at: m.updated_at, findings: m.findings };
  });

export const refreshSeoFindings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { userId } = context as { userId: string };
    await assertAdmin(userId);
    const m = await loadManifest();
    const refreshed = await liveCheck(m.findings);
    return { updated_at: new Date().toISOString(), findings: refreshed };
  });

const COLS = [
  "id",
  "category",
  "name",
  "severity",
  "status",
  "last_checked",
  "evidence_url",
  "source_file",
  "change_summary",
  "approved_by",
] as const;

function csvEscape(v: unknown): string {
  if (v === null || v === undefined) return "";
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export type FindingsExportInput = {
  onlyFailing?: boolean;
};

export const exportSeoFindingsCsv = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: FindingsExportInput) => d ?? {})
  .handler(async ({ data, context }) => {
    const { userId } = context as { userId: string };
    await assertAdmin(userId);
    const m = await loadManifest();
    let rows = m.findings;
    if (data?.onlyFailing) rows = rows.filter((r) => r.status === "failing");
    const header = COLS.join(",");
    const body = rows
      .map((r) => COLS.map((c) => csvEscape((r as unknown as Record<string, unknown>)[c])).join(","))
      .join("\n");
    const csv = `${header}\n${body}\n`;
    const suffix = data?.onlyFailing ? "failing" : "all";
    return {
      filename: `seo-findings-${suffix}-${new Date().toISOString().slice(0, 10)}.csv`,
      csv,
      count: rows.length,
    };
  });
