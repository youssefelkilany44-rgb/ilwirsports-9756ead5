/**
 * Spec 036: unattended, bounded Google URL Inspection observations.
 * A valid sitemap URL is only a discovery hint; this never promises or
 * requests guaranteed inclusion in Google Search. Cron-only POST.
 */
import { createFileRoute } from "@tanstack/react-router";
import { requireCronAuth } from "@/lib/cron-auth.server";
import { classifySeoIndexRecovery, summarizeSeoIndexRecovery } from "@/lib/seo-index-recovery-policy";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  canonicalPublicSitemapUrls, dailyInspectionBatch, prioritizedInspectionBatch,
  normalizeIndexInspection, INDEX_MONITOR_ORIGIN, type IndexObservation,
  type PreviousIndexInspection, type PublicSitemapSource,
} from "@/lib/seo-index-monitor-policy";

const GATEWAY = "https://connector-gateway.lovable.dev/google_search_console";
const SITE = INDEX_MONITOR_ORIGIN + "/";
// Source of truth: the eight public child sitemaps advertised by /sitemap.xml.
// Never crawl user-discovered/auth/admin routes or use the restricted Indexing API.
const SITEMAPS = [
  { section: "pages", url: SITE + "sitemap-pages.xml" },
  { section: "clubs", url: SITE + "sitemap-clubs.xml" },
  { section: "sessions", url: SITE + "sitemap-sessions.xml" },
  { section: "blog", url: SITE + "sitemap-blog.xml" },
  { section: "articles", url: SITE + "sitemap-articles.xml" },
  { section: "sports", url: SITE + "sitemap-sports.xml" },
  { section: "products", url: SITE + "sitemap-products.xml" },
  { section: "venues", url: SITE + "sitemap-venues.xml" },
] as const;
const FETCH_TIMEOUT = 8000;

async function readChildSitemap(url: string): Promise<string> {
  const response = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT) });
  if (!response.ok) throw new Error(`child_sitemap_http_${response.status}`);
  const body = await response.text();
  if (body.length > 2_000_000 || !/<urlset\b/.test(body)) {
    throw new Error("invalid_child_sitemap");
  }
  return body;
}

type InspectionResult =
  | { ok: true; observation: IndexObservation }
  | { ok: false; reason: string; rateLimited: boolean };

async function inspect(
  url: string, headers: Record<string, string>, at: string,
): Promise<InspectionResult> {
  try {
    const response = await fetch(GATEWAY + "/v1/urlInspection/index:inspect", {
      method: "POST",
      headers,
      body: JSON.stringify({ inspectionUrl: url, siteUrl: SITE }),
      signal: AbortSignal.timeout(FETCH_TIMEOUT),
    });
    if (!response.ok) return {
      ok: false, reason: `google_http_${response.status}`, rateLimited: response.status === 429,
    };
    const observation = normalizeIndexInspection(url, await response.json(), at);
    return observation ? { ok: true, observation } :
      { ok: false, reason: "missing_google_index_status", rateLimited: false };
  } catch {
    return { ok: false, reason: "google_request_timeout_or_network", rateLimited: false };
  }
}

export const Route = createFileRoute("/api/public/hooks/gsc-index-monitor")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const denied = await requireCronAuth(request);
        if (denied) return denied;
        const lovableKey = process.env.LOVABLE_API_KEY;
        const gscKey = process.env.GOOGLE_SEARCH_CONSOLE_API_KEY;
        if (!lovableKey || !gscKey) {
          return Response.json({ ok: false, reason: "gsc_runtime_credentials_missing" }, { status: 503 });
        }
        let sources: PublicSitemapSource[];
        try {
          sources = await Promise.all(SITEMAPS.map(async ({ section, url }) => ({
            section, xml: await readChildSitemap(url),
          })));
        } catch {
          // Never call Google on a partial or stale sitemap inventory.
          return Response.json({ ok: false, reason: "public_sitemaps_unavailable" }, { status: 502 });
        }
        const eligible = canonicalPublicSitemapUrls(sources);
        if (!eligible.length) {
          return Response.json({ ok: false, reason: "no_eligible_public_urls" }, { status: 503 });
        }
        const today = new Date().toISOString().slice(0, 10);
        // Prefer never-inspected public articles, then stale observations.
        // Reserve half the daily budget for rotating across every other
        // canonical sitemap URL; this is still only read-only Inspection API.
        const publicArticles = canonicalPublicSitemapUrls(
          sources.filter((item) => item.section === "articles"),
        );
        const { data: history, error: historyError } = await supabaseAdmin
          .from("seo_index_inspections" as never)
          .select("url,inspected_at,verdict")
          .order("inspected_at", { ascending: false })
          .limit(1500);
        const batch = historyError
          ? dailyInspectionBatch(eligible, today)
          : prioritizedInspectionBatch(
              eligible, publicArticles,
              (history ?? []) as PreviousIndexInspection[], today,
            );
        const headers = {
          Authorization: `Bearer ${lovableKey}`,
          "X-Connection-Api-Key": gscKey,
          "Content-Type": "application/json",
        };
        const at = new Date().toISOString();
        const successful: IndexObservation[] = [];
        const issues: Array<{ url: string; reason: string }> = [];
        let rateLimited = false;
        // Four parallel requests, two waves at most. Never exceed eight daily
        // inspection attempts, including failures and cancelled/invalid rows.
        for (let i = 0; i < batch.length && !rateLimited; i += 4) {
          const results = await Promise.all(batch.slice(i, i + 4)
            .map((url) => inspect(url, headers, at)));
          for (let j = 0; j < results.length; j++) {
            const item = results[j];
            if (item.ok) successful.push(item.observation);
            else {
              issues.push({ url: batch[i + j], reason: item.reason });
              if (item.rateLimited) rateLimited = true;
            }
          }
        }
        if (successful.length) {
          const { error } = await supabaseAdmin.from("seo_index_inspections" as never)
            .upsert(successful as never, { onConflict: "url" } as never);
          if (error) return Response.json(
            { ok: false, reason: "private_monitor_storage_unavailable", inspected: successful.length },
            { status: 503 },
          );
        }
        return Response.json({
          ok: issues.length === 0,
          inspected_at: at,
          eligible_in_sitemaps: eligible.length,
          sitemap_families: sources.length,
          inspection_selection: historyError ? "rotating_fallback" : "uninspected_articles_first",
          featured_article_urls: publicArticles.length,
          inspected_scope: "public_canonical_sitemap_urls_only",
          attempted: successful.length + issues.length,
          observed: successful.length,
          google_reported_pass: successful.filter((x) => x.verdict === "PASS").length,
          google_not_confirmed: successful.filter((x) => x.verdict !== "PASS").length,
          // Deterministic remediation triage for the inspected PUBLIC sitemap
          // URLs, not a Google indexing request, ranking claim or mutation.
          recovery_summary: summarizeSeoIndexRecovery(successful),
          recovery_actions: successful.map(classifySeoIndexRecovery)
            .filter((entry) => entry.action !== "confirmed_indexed").slice(0, 8),
          issues,
          rate_limited: rateLimited,
          note: "Inspection is evidence, not a guarantee of inclusion or ranking.",
        }, { status: issues.length ? 503 : 200 });
      },
    },
  },
});
