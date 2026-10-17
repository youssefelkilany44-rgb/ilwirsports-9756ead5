/**
 * Admin SEO findings registry.
 *
 * Reads public/seo-findings.json, layers DB-backed approvals on top,
 * and exposes admin-gated server functions for listing, refresh, CSV export,
 * approval workflow, evidence proxying, and triggering the CI SEO audit.
 */
import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { hasAdminAuthority } from "@/lib/require-admin.server";

export type FindingStatus = "fixed" | "failing" | "pending" | "ignored";
export type FindingSeverity = "low" | "mid" | "high" | "critical";

export interface FindingApproval {
  id: string;
  finding_id: string;
  approver_id: string;
  approver_label: string;
  notes: string | null;
  approved_at: string;
}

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
  approvals?: FindingApproval[];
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
  if (!hasAdminAuthority((data ?? []).map((r: { role: string }) => r.role))) {
    throw new Error("Admin access required");
  }
}

async function attachApprovals(findings: SeoFinding[]): Promise<SeoFinding[]> {
  const { data, error } = await supabaseAdmin
    .from("seo_finding_approvals")
    .select("*")
    .order("approved_at", { ascending: false });
  if (error) return findings;
  const byId = new Map<string, FindingApproval[]>();
  for (const a of (data ?? []) as FindingApproval[]) {
    const arr = byId.get(a.finding_id) ?? [];
    arr.push(a);
    byId.set(a.finding_id, arr);
  }
  return findings.map((f) => ({ ...f, approvals: byId.get(f.id) ?? [] }));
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
      return { ...f, last_checked: now, status: sitemapOk && robotsOk ? f.status : "failing" };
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
    const withApprovals = await attachApprovals(m.findings);
    return { updated_at: m.updated_at, findings: withApprovals };
  });

export const refreshSeoFindings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { userId } = context as { userId: string };
    await assertAdmin(userId);
    const m = await loadManifest();
    const refreshed = await liveCheck(m.findings);
    const withApprovals = await attachApprovals(refreshed);
    return { updated_at: new Date().toISOString(), findings: withApprovals };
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

export type FindingsExportInput = { onlyFailing?: boolean };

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
      .map((r) =>
        COLS.map((c) => csvEscape((r as unknown as Record<string, unknown>)[c])).join(","),
      )
      .join("\n");
    const csv = `${header}\n${body}\n`;
    const suffix = data?.onlyFailing ? "failing" : "all";
    return {
      filename: `seo-findings-${suffix}-${new Date().toISOString().slice(0, 10)}.csv`,
      csv,
      count: rows.length,
    };
  });

// --- Approvals ---

export type ApproveFindingInput = {
  finding_id: string;
  approver_label: string;
  notes?: string;
};

export const approveSeoFinding = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: ApproveFindingInput) => {
    if (!d?.finding_id || !d?.approver_label)
      throw new Error("finding_id and approver_label required");
    return d;
  })
  .handler(async ({ data, context }) => {
    const { userId } = context as { userId: string };
    await assertAdmin(userId);
    const { data: row, error } = await supabaseAdmin
      .from("seo_finding_approvals")
      .insert({
        finding_id: data.finding_id,
        approver_id: userId,
        approver_label: data.approver_label.slice(0, 200),
        notes: data.notes?.slice(0, 2000) ?? null,
      })
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    return row as FindingApproval;
  });

// --- Evidence proxy (admin-only, same-origin restricted) ---

const ALLOWED_EVIDENCE_HOSTS = new Set([
  "ilwirsports.app",
  "www.ilwirsports.app",
  "ilwirsports.lovable.app",
]);

export type EvidenceInput = { url: string };

export const fetchEvidence = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: EvidenceInput) => {
    if (!d?.url) throw new Error("url required");
    return d;
  })
  .handler(async ({ data, context }) => {
    const { userId } = context as { userId: string };
    await assertAdmin(userId);
    let target: URL;
    try {
      target = new URL(data.url);
    } catch {
      throw new Error("Invalid URL");
    }
    if (!ALLOWED_EVIDENCE_HOSTS.has(target.hostname)) {
      // fall back to same-origin
      const origin = new URL(getRequest().url).origin;
      const allow = new URL(origin);
      if (target.hostname !== allow.hostname) {
        throw new Error(`Host not allowed: ${target.hostname}`);
      }
    }
    const res = await fetch(target.toString(), {
      headers: { "user-agent": "ILWIR-admin-evidence" },
    });
    const contentType = res.headers.get("content-type") ?? "text/plain";
    const text = await res.text();
    // Extract <head> meta for HTML responses
    const metaTags: { name: string; content: string }[] = [];
    let title: string | null = null;
    if (/text\/html/i.test(contentType)) {
      title = /<title>([^<]*)<\/title>/i.exec(text)?.[1] ?? null;
      const re =
        /<meta\s+[^>]*?(?:name|property)=["']([^"']+)["'][^>]*?content=["']([^"']*)["'][^>]*>/gi;
      let m: RegExpExecArray | null;
      while ((m = re.exec(text))) metaTags.push({ name: m[1], content: m[2] });
    }
    return {
      url: target.toString(),
      status: res.status,
      contentType,
      body: text.slice(0, 200_000),
      title,
      metaTags,
    };
  });

// --- GitHub workflow_dispatch trigger ---

export const triggerCiSeoAudit = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { userId } = context as { userId: string };
    await assertAdmin(userId);
    const token = process.env.GITHUB_TOKEN;
    const repo = process.env.GITHUB_REPO; // e.g. "ilwirsports/ilwir"
    const workflow = process.env.GITHUB_SEO_WORKFLOW ?? "seo-audit.yml";
    const ref = process.env.GITHUB_REF_NAME ?? "main";
    if (!token || !repo) {
      throw new Error(
        "GitHub integration not configured. Add GITHUB_TOKEN and GITHUB_REPO secrets.",
      );
    }
    const dispatch = await fetch(
      `https://api.github.com/repos/${repo}/actions/workflows/${workflow}/dispatches`,
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${token}`,
          accept: "application/vnd.github+json",
          "x-github-api-version": "2022-11-28",
          "content-type": "application/json",
          "user-agent": "ILWIR-SEO-Audit/1.0",
        },
        body: JSON.stringify({ ref }),
      },
    );
    if (!dispatch.ok) {
      const body = await dispatch.text().catch(() => "");
      throw new Error(`GitHub dispatch failed (${dispatch.status}): ${body.slice(0, 200)}`);
    }
    // Best-effort: read latest run
    const runs = await fetch(
      `https://api.github.com/repos/${repo}/actions/workflows/${workflow}/runs?per_page=1`,
      {
        headers: {
          authorization: `Bearer ${token}`,
          accept: "application/vnd.github+json",
          "user-agent": "ILWIR-SEO-Audit/1.0",
        },
      },
    );

    let latest: { id: number; html_url: string; status: string; created_at: string } | null = null;
    if (runs.ok) {
      const j = (await runs.json()) as {
        workflow_runs?: { id: number; html_url: string; status: string; created_at: string }[];
      };
      latest = j.workflow_runs?.[0] ?? null;
    }
    return { dispatched: true, ref, workflow, latest };
  });

export type CiRunStatus = {
  id: number | null;
  status: string; // queued | in_progress | completed | unknown
  conclusion: string | null; // success | failure | cancelled | null
  html_url: string | null;
  created_at: string | null;
  updated_at: string | null;
};

export const getCiSeoAuditStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<CiRunStatus> => {
    const { userId } = context as { userId: string };
    await assertAdmin(userId);
    const token = process.env.GITHUB_TOKEN;
    const repo = process.env.GITHUB_REPO;
    const workflow = process.env.GITHUB_SEO_WORKFLOW ?? "seo-audit.yml";
    if (!token || !repo) {
      return {
        id: null,
        status: "unconfigured",
        conclusion: null,
        html_url: null,
        created_at: null,
        updated_at: null,
      };
    }
    const res = await fetch(
      `https://api.github.com/repos/${repo}/actions/workflows/${workflow}/runs?per_page=1`,
      {
        headers: {
          authorization: `Bearer ${token}`,
          accept: "application/vnd.github+json",
          "user-agent": "ILWIR-SEO-Audit/1.0",
        },
      },
    );
    if (!res.ok)
      return {
        id: null,
        status: "unknown",
        conclusion: null,
        html_url: null,
        created_at: null,
        updated_at: null,
      };
    const j = (await res.json()) as {
      workflow_runs?: {
        id: number;
        status: string;
        conclusion: string | null;
        html_url: string;
        created_at: string;
        updated_at: string;
      }[];
    };
    const r = j.workflow_runs?.[0];
    if (!r)
      return {
        id: null,
        status: "none",
        conclusion: null,
        html_url: null,
        created_at: null,
        updated_at: null,
      };
    return {
      id: r.id,
      status: r.status,
      conclusion: r.conclusion,
      html_url: r.html_url,
      created_at: r.created_at,
      updated_at: r.updated_at,
    };
  });
