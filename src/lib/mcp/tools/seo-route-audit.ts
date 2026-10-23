/**
 * Spec 022 T060 (FR-029) — staff-only SEO route audit tool.
 *
 * Fetches only allow-listed `https://ilwirsports.app/*` URLs (strictly validating
 * `new URL(target).origin === "https://ilwirsports.app"` and protocol `https:`,
 * refusing anything else with `ssrf_blocked`) and parses HTTP status, `<title>`,
 * meta description, visible word count, canonical URL, robots meta, JSON-LD
 * `@type` values, and AdSense tags. Writes an audit entry via `logAdminMutation`.
 */
import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { errorResult, jsonResult, supabaseServiceRole } from "./_admin";
import { logAdminMutation } from "./_admin-audit";
import { guardStaffError, requireStaff, STAFF_ROLES } from "./_staff";

export const ALLOWED_ORIGIN = "https://ilwirsports.app";

/** m5: per-fetch timeout and body cap so one slow or huge route cannot stall or flood the tool. */
export const FETCH_TIMEOUT_MS = 8000;
export const MAX_BODY_BYTES = 1_500_000;

/** Reads at most MAX_BODY_BYTES of the body and stops; the audit only needs the head of the HTML. */
export async function readCappedText(res: Response, maxBytes = MAX_BODY_BYTES): Promise<string> {
  if (!res.body) return "";
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let received = 0;
  let text = "";
  while (received < maxBytes) {
    const { done, value } = await reader.read();
    if (done || !value) break;
    received += value.byteLength;
    text += decoder.decode(value, { stream: true });
  }
  await reader.cancel().catch(() => undefined);
  return text.slice(0, maxBytes);
}

export const DEFAULT_AUDIT_URLS = [
  "https://ilwirsports.app/",
  "https://ilwirsports.app/sessions",
  "https://ilwirsports.app/clubs",
  "https://ilwirsports.app/leagues",
  "https://ilwirsports.app/store",
  "https://ilwirsports.app/blog",
] as const;

export function validateAllowlistedUrl(rawTarget: string): { ok: true; url: string } | { ok: false; code: "ssrf_blocked" } {
  const trimmed = typeof rawTarget === "string" ? rawTarget.trim() : "";
  if (!trimmed) return { ok: false, code: "ssrf_blocked" };
  const candidate =
    trimmed.startsWith("/") && !trimmed.startsWith("//")
      ? `${ALLOWED_ORIGIN}${trimmed}`
      : trimmed;
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return { ok: false, code: "ssrf_blocked" };
  }
  if (
    parsed.protocol !== "https:" ||
    parsed.origin !== ALLOWED_ORIGIN ||
    parsed.hostname !== "ilwirsports.app" ||
    parsed.username !== "" ||
    parsed.password !== ""
  ) {
    return { ok: false, code: "ssrf_blocked" };
  }
  return { ok: true, url: parsed.toString() };
}

function extractMetaContent(html: string, nameOrProp: string): string | null {
  const escaped = nameOrProp.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re1 = new RegExp(
    `<meta[^>]+(?:name|property)=["']${escaped}["'][^>]+content=["']([^"']*)["'][^>]*>`,
    "i",
  );
  const m1 = html.match(re1);
  if (m1) return m1[1].trim();
  const re2 = new RegExp(
    `<meta[^>]+content=["']([^"']*)["'][^>]+(?:name|property)=["']${escaped}["'][^>]*>`,
    "i",
  );
  const m2 = html.match(re2);
  return m2 ? m2[1].trim() : null;
}

function extractCanonical(html: string): string | null {
  const m1 = html.match(/<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["'][^>]*>/i);
  if (m1) return m1[1].trim();
  const m2 = html.match(/<link[^>]+href=["']([^"']+)["'][^>]+rel=["']canonical["'][^>]*>/i);
  return m2 ? m2[1].trim() : null;
}

function extractJsonLdTypes(html: string): string[] {
  const types: string[] = [];
  const scriptRe = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  const collectTypes = (node: unknown) => {
    if (!node) return;
    if (Array.isArray(node)) {
      for (const item of node) collectTypes(item);
      return;
    }
    if (typeof node === "object") {
      const obj = node as Record<string, unknown>;
      const t = obj["@type"];
      if (typeof t === "string") types.push(t);
      else if (Array.isArray(t)) {
        for (const sub of t) if (typeof sub === "string") types.push(sub);
      }
      if (Array.isArray(obj["@graph"])) {
        collectTypes(obj["@graph"]);
      }
    }
  };
  let match: RegExpExecArray | null;
  while ((match = scriptRe.exec(html)) !== null) {
    try {
      const parsed = JSON.parse(match[1].trim());
      collectTypes(parsed);
    } catch {
      /* ignore malformed JSON-LD block */
    }
  }
  return Array.from(new Set(types));
}

function countVisibleWords(html: string): number {
  const bodyMatch = html.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  const source = bodyMatch ? bodyMatch[1] : html;
  const text = source
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&[a-z0-9#]+;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!text) return 0;
  return text.split(" ").filter(Boolean).length;
}

export function parseHtmlSeoAudit(url: string, status: number, html: string) {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? titleMatch[1].replace(/\s+/g, " ").trim() : null;
  const metaDescription = extractMetaContent(html, "description");
  const robots = extractMetaContent(html, "robots");
  const canonical = extractCanonical(html);
  const wordCount = countVisibleWords(html);
  const jsonLdTypes = extractJsonLdTypes(html);
  const adsenseMetaAccount = extractMetaContent(html, "google-adsense-account");
  const hasAdsenseLoader = /pagead2\.googlesyndication\.com\/pagead\/js\/adsbygoogle\.js/i.test(html);
  const adSlotMatches = html.match(/<ins[^>]+class=["'][^"']*adsbygoogle[^"']*["']/gi);

  return {
    url,
    status,
    ok: status >= 200 && status < 300,
    title,
    meta_description: metaDescription,
    word_count: wordCount,
    canonical,
    robots,
    noindex: Boolean(robots && /noindex/i.test(robots)),
    json_ld_types: jsonLdTypes,
    adsense: {
      meta_account: adsenseMetaAccount,
      has_loader_script: hasAdsenseLoader,
      ad_slot_count: adSlotMatches ? adSlotMatches.length : 0,
    },
  };
}

export default defineTool({
  name: "seo_route_audit",
  title: "Staff: SEO route audit (allow-listed to ilwirsports.app)",
  description:
    "Staff-only (STAFF_ROLES). Audits one or more allow-listed https://ilwirsports.app/* URLs and returns HTTP status, <title>, meta description, visible word count, canonical URL, robots meta, JSON-LD @type list, and AdSense tags. Any non-ilwirsports.app or non-HTTPS URL is refused with ssrf_blocked.",
  inputSchema: {
    url: z.string().min(1).max(500).optional(),
    urls: z.array(z.string().min(1).max(500)).min(1).max(25).optional(),
    reason: z.string().trim().min(8).max(500),
    trace_id: z.string().max(128).optional().nullable(),
  },
  annotations: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  handler: async ({ url, urls, reason, trace_id }, ctx) => {
    const guard = await requireStaff(ctx, STAFF_ROLES);
    if (!guard.ok) return guardStaffError(guard);

    const normalizedReason = typeof reason === "string" ? reason.trim() : "";
    if (normalizedReason.length < 8) {
      return errorResult("A reason of at least 8 characters is required.", "invalid_input");
    }

    const rawTargets = urls?.length ? urls : url ? [url] : [...DEFAULT_AUDIT_URLS];
    const validatedUrls: string[] = [];

    for (const raw of rawTargets) {
      const check = validateAllowlistedUrl(raw);
      if (!check.ok) {
        return errorResult(
          "URL blocked by SSRF guard: only https://ilwirsports.app/* URLs are permitted.",
          "ssrf_blocked",
        );
      }
      validatedUrls.push(check.url);
    }

    const results = [];
    for (const targetUrl of validatedUrls) {
      try {
        const res = await globalThis.fetch(targetUrl, {
          method: "GET",
          redirect: "manual",
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
          headers: {
            accept: "text/html,application/xhtml+xml",
            "user-agent": "ILWIR-MCP-SeoAudit/1.0",
          },
        });
        const html = await readCappedText(res);
        results.push(parseHtmlSeoAudit(targetUrl, res.status, html));
      } catch {
        results.push({
          url: targetUrl,
          status: 0,
          ok: false,
          title: null,
          meta_description: null,
          word_count: 0,
          canonical: null,
          robots: null,
          noindex: false,
          json_ld_types: [],
          adsense: {
            meta_account: null,
            has_loader_script: false,
            ad_slot_count: 0,
          },
        });
      }
    }

    const sb = supabaseServiceRole();
    try {
      await logAdminMutation(sb, guard.userId, "mcp.seo_route_audit", {
        tool: "seo_route_audit",
        table: "seo_audit",
        traceId: trace_id ?? null,
        dryRun: true,
        rowCount: results.length,
        extra: {
          reason: normalizedReason,
          urls: validatedUrls,
        },
      });
    } catch {
      return errorResult("SEO audit completed, but the audit log entry could not be recorded.", "audit_failed");
    }

    return jsonResult(
      {
        audited_count: results.length,
        routes: results,
      },
      "seo_route_audit",
    );
  },
});
