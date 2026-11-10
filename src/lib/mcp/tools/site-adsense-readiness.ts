/**
 * Spec 022 T060 (FR-029) — staff-only AdSense site readiness audit tool.
 *
 * Audits:
 *   1. `ads.txt` on `https://ilwirsports.app/ads.txt` (publisher line + DIRECT)
 *   2. `robots.txt` on `https://ilwirsports.app/robots.txt` (`Mediapartners-Google` allowed)
 *   3. Trust pages (`/about`, `/contact`, `/privacy`, `/terms`, `/cookies`, `/disclaimer`, `/editorial-policy`) returning HTTP 200
 *   4. AdSense loader script presence (`pagead2.googlesyndication.com/pagead/js/adsbygoogle.js` / review-mode config)
 *   5. Internal editorial quality heuristic: 15 source-backed published articles
 *      with readiness >=60. This number is NOT an official Google minimum.
 */
import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { buildReadinessReport } from "@/lib/admin-articles.functions";
import { adsEnabled, adsenseLoaderAllowed, adsensePublisherId, adsReviewMode } from "@/lib/ads-config";
import { classifyToolError, safeDatabaseError } from "../_telemetry";
import { errorResult, jsonResult, supabaseServiceRole } from "./_admin";
import { logAdminMutation } from "./_admin-audit";
import { guardStaffError, requireStaff, STAFF_ROLES } from "./_staff";
import { ALLOWED_ORIGIN, FETCH_TIMEOUT_MS, readCappedText } from "./seo-route-audit";

export const TRUST_PAGE_PATHS = [
  "/about",
  "/contact",
  "/privacy",
  "/terms",
  "/cookies",
  "/disclaimer",
  "/editorial-policy",
] as const;

export const MIN_PUBLISHED_ARTICLES = 15;
/** m5: bound the article read; the readiness count only needs a sample far above the threshold. */
const ARTICLE_QUERY_LIMIT = 200;
export const MIN_ARTICLE_READINESS_SCORE = 60;

function hasMediapartnersAllow(robotsText: string): boolean {
  const groups = robotsText
    .split(/\r?\n(?=User-agent:\s*)/i)
    .filter((block) => /^User-agent:\s*/i.test(block.trim()));
  const mpGroup = groups.find((g) => /User-agent:\s*Mediapartners-Google/i.test(g));
  if (!mpGroup) return false;
  return /(?:^|\r?\n)Allow:\s*\/(?:\s|$)/i.test(mpGroup);
}

function hasValidSources(metadata: unknown): boolean {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) return false;
  const sources = (metadata as Record<string, unknown>).sources;
  if (Array.isArray(sources)) return sources.length > 0;
  if (typeof sources === "string") return sources.trim().length > 0;
  if (sources && typeof sources === "object") return Object.keys(sources).length > 0;
  return false;
}

export default defineTool({
  name: "site_adsense_readiness",
  title: "Staff: site AdSense readiness audit",
  description:
    "Staff-only (STAFF_ROLES). Audits ads.txt, robots access, seven trust pages, loader availability, and an INTERNAL editorial heuristic: >=15 published source-backed articles with readiness >=60. Google does not require a fixed 15-article minimum and approval is external.",
  inputSchema: {
    reason: z.string().trim().min(8).max(500),
    trace_id: z.string().max(128).optional().nullable(),
  },
  annotations: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  handler: async ({ reason, trace_id }, ctx) => {
    const guard = await requireStaff(ctx, STAFF_ROLES);
    if (!guard.ok) return guardStaffError(guard);

    const normalizedReason = typeof reason === "string" ? reason.trim() : "";
    if (normalizedReason.length < 8) {
      return errorResult("A reason of at least 8 characters is required.", "invalid_input");
    }

    const pubIdRaw = adsensePublisherId().replace(/^ca-/, "");

    // 1. ads.txt check
    let adsTxtStatus = 0;
    let adsTxtBody = "";
    try {
      const res = await globalThis.fetch(`${ALLOWED_ORIGIN}/ads.txt`, {
        method: "GET",
        redirect: "manual",
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      adsTxtStatus = res.status;
      adsTxtBody = await readCappedText(res);
    } catch {
      adsTxtStatus = 0;
    }
    const adsTxtOk =
      adsTxtStatus === 200 &&
      /google\.com/i.test(adsTxtBody) &&
      adsTxtBody.toLowerCase().includes(pubIdRaw.toLowerCase()) &&
      /\bDIRECT\b/i.test(adsTxtBody);

    // 2. robots.txt check
    let robotsStatus = 0;
    let robotsBody = "";
    try {
      const res = await globalThis.fetch(`${ALLOWED_ORIGIN}/robots.txt`, {
        method: "GET",
        redirect: "manual",
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      robotsStatus = res.status;
      robotsBody = await readCappedText(res);
    } catch {
      robotsStatus = 0;
    }
    const mediapartnersAllowed = robotsStatus === 200 && hasMediapartnersAllow(robotsBody);

    // 3. Trust pages check + homepage loader check
    const trustPages: Array<{ path: string; status: number; ok: boolean; noindex: boolean }> = [];
    for (const path of TRUST_PAGE_PATHS) {
      try {
        const res = await globalThis.fetch(`${ALLOWED_ORIGIN}${path}`, {
          method: "GET",
          redirect: "manual",
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        });
        const html = await readCappedText(res);
        const noindex = /<meta[^>]+name=["']robots["'][^>]+content=["'][^"']*noindex/i.test(html);
        trustPages.push({
          path,
          status: res.status,
          ok: res.status === 200 && !noindex,
          noindex,
        });
      } catch {
        trustPages.push({ path, status: 0, ok: false, noindex: false });
      }
    }
    const trustPagesOk = trustPages.every((p) => p.ok);

    // 4. AdSense loader script presence
    let homeHtml = "";
    try {
      const res = await globalThis.fetch(`${ALLOWED_ORIGIN}/`, {
        method: "GET",
        redirect: "manual",
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      homeHtml = await readCappedText(res);
    } catch {
      homeHtml = "";
    }
    const scriptInHtml = /pagead2\.googlesyndication\.com\/pagead\/js\/adsbygoogle\.js/i.test(homeHtml);
    const metaInHtml = /<meta[^>]+name=["']google-adsense-account["']/i.test(homeHtml);
    const loaderPresent = scriptInHtml || metaInHtml;

    // 5. Published articles check (>= 15 with readiness >= 60 and metadata.sources present)
    const sb = supabaseServiceRole();
    const { data: publishedRows, error: artErr } = await sb
      .from("articles")
      .select(
        "id, slug, title, body_md, hero_url, author_name, faq, sport_slug, country_code, city, status, published_at, metadata",
      )
      .eq("status", "published")
      .limit(ARTICLE_QUERY_LIMIT);

    if (artErr) {
      const classified = classifyToolError(artErr);
      const safe =
        classified.code === "uncaught"
          ? safeDatabaseError((artErr as { code?: unknown }).code, "read_failed")
          : classified;
      return errorResult(safe.message, safe.code);
    }

    const rows = (publishedRows ?? []) as Array<Record<string, unknown>>;
    let qualifiedCount = 0;
    const unqualifiedSlugs: string[] = [];

    for (const row of rows) {
      const meta =
        row.metadata && typeof row.metadata === "object" && !Array.isArray(row.metadata)
          ? (row.metadata as Record<string, unknown>)
          : {};
      const sourcesPresent = hasValidSources(meta);
      let score: number;
      if (typeof meta.readiness_score === "number" && Number.isFinite(meta.readiness_score)) {
        score = meta.readiness_score;
      } else {
        const rep = await buildReadinessReport({
          id: String(row.id ?? ""),
          slug: String(row.slug ?? ""),
          title: (row.title as string | null) ?? null,
          body_md: (row.body_md as string | null) ?? "",
          hero_url: (row.hero_url as string | null) ?? null,
          author_name: (row.author_name as string | null) ?? null,
          faq: Array.isArray(row.faq) ? (row.faq as Array<{ q: string; a: string }>) : [],
          sport_slug: (row.sport_slug as string | null) ?? null,
          country_code: (row.country_code as string | null) ?? null,
          city: (row.city as string | null) ?? null,
        });
        score = rep.score;
      }

      if (score >= MIN_ARTICLE_READINESS_SCORE && sourcesPresent) {
        qualifiedCount += 1;
      } else if (typeof row.slug === "string") {
        unqualifiedSlugs.push(row.slug);
      }
    }

    const articlesReady = qualifiedCount >= MIN_PUBLISHED_ARTICLES;
    const overallReady =
      adsTxtOk && mediapartnersAllowed && trustPagesOk && loaderPresent && articlesReady;

    try {
      await logAdminMutation(sb, guard.userId, "mcp.site_adsense_readiness", {
        tool: "site_adsense_readiness",
        table: "adsense_readiness",
        traceId: trace_id ?? null,
        dryRun: true,
        rowCount: 1,
        extra: {
          reason: normalizedReason,
          ready: overallReady,
          qualified_articles: qualifiedCount,
        },
      });
    } catch {
      return errorResult(
        "AdSense readiness audited, but the audit log entry could not be recorded.",
        "audit_failed",
      );
    }

    return jsonResult(
      {
        ready: overallReady,
        ads_txt: {
          status: adsTxtStatus,
          ok: adsTxtOk,
          publisher_id: pubIdRaw,
        },
        robots_txt: {
          status: robotsStatus,
          mediapartners_google_allowed: mediapartnersAllowed,
          ok: mediapartnersAllowed,
        },
        trust_pages: {
          ok: trustPagesOk,
          pages: trustPages,
        },
        adsense_loader: {
          ok: loaderPresent,
          script_in_html: scriptInHtml,
          meta_in_html: metaInHtml,
          config_ads_enabled: adsEnabled(),
          config_review_mode: adsReviewMode(),
          config_loader_allowed: adsenseLoaderAllowed(),
        },
        articles: {
          ok: articlesReady,
          published_count: rows.length,
          qualified_count: qualifiedCount,
          required_count: MIN_PUBLISHED_ARTICLES,
          threshold_basis: "internal_editorial_heuristic_not_google_policy",
          min_readiness_score: MIN_ARTICLE_READINESS_SCORE,
          unqualified_slugs: unqualifiedSlugs,
        },
      },
      "adsense_readiness",
    );
  },
});
