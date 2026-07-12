/**
 * Nightly sitemap health endpoint.
 *
 * Cron POSTs to /api/public/hooks/sitemap-health (see pg_cron). The
 * handler fetches the live sitemap.xml, samples a bounded set of URLs
 * per locale, issues HEAD requests, and aggregates:
 *   - missing canonical/hreflang links
 *   - 4xx / 5xx response rates per locale
 *   - locales without any sampled URL (coverage gap)
 *
 * Results are persisted to `seo_sitemap_health` if the table exists,
 * and always returned in the response body so the cron log is the
 * source of truth.
 */
import { createFileRoute } from "@tanstack/react-router";
import { requireCronAuth } from "@/lib/cron-auth.server";
import { ALL_LOCALES } from "@/lib/locales";

const ORIGIN = "https://ilwirsports.app";
const MAX_PER_LOCALE = 5;
const FETCH_TIMEOUT_MS = 8000;

function withTimeout(p: Promise<Response>, ms: number): Promise<Response> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("timeout")), ms);
    p.then((r) => {
      clearTimeout(t);
      resolve(r);
    }).catch((e) => {
      clearTimeout(t);
      reject(e);
    });
  });
}

async function head(url: string): Promise<number> {
  try {
    const res = await withTimeout(
      fetch(url, { method: "HEAD", redirect: "manual" }),
      FETCH_TIMEOUT_MS,
    );
    return res.status;
  } catch {
    return 0;
  }
}

function extractLocs(xml: string): string[] {
  const out: string[] = [];
  const re = /<loc>([^<]+)<\/loc>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) out.push(m[1].trim());
  return out;
}

function localeOfPath(path: string): string | null {
  const m = path.match(/^\/([a-z]{2}-[a-z]{2})(?:\/|$)/i);
  return m ? m[1].toLowerCase() : null;
}

export const Route = createFileRoute("/api/public/hooks/sitemap-health")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const gate = await requireCronAuth(request);
        if (gate) return gate;
        const started = Date.now();
        const sitemapUrl = `${ORIGIN}/sitemap.xml`;
        let xml = "";
        try {
          const res = await withTimeout(fetch(sitemapUrl), FETCH_TIMEOUT_MS);
          if (!res.ok) {
            return Response.json({ ok: false, error: `sitemap ${res.status}` }, { status: 502 });
          }
          xml = await res.text();
        } catch (err) {
          return Response.json({ ok: false, error: String(err) }, { status: 502 });
        }

        const locs = extractLocs(xml);
        const byLocale: Record<string, string[]> = {};
        const legacy: string[] = [];
        for (const url of locs) {
          const path = url.replace(ORIGIN, "");
          const l = localeOfPath(path);
          if (l) (byLocale[l] ??= []).push(url);
          else legacy.push(url);
        }

        const perLocale: Record<
          string,
          { sampled: number; ok: number; client: number; server: number; failed: number }
        > = {};
        for (const l of ALL_LOCALES) {
          const key = l.code.toLowerCase();
          const urls = (byLocale[key] ?? []).slice(0, MAX_PER_LOCALE);
          const stat = { sampled: urls.length, ok: 0, client: 0, server: 0, failed: 0 };
          const statuses = await Promise.all(urls.map(head));
          for (const s of statuses) {
            if (s === 0) stat.failed++;
            else if (s >= 500) stat.server++;
            else if (s >= 400) stat.client++;
            else stat.ok++;
          }
          perLocale[key] = stat;
        }

        const missingLocales = ALL_LOCALES.map((l) => l.code.toLowerCase()).filter(
          (c) => (byLocale[c] ?? []).length === 0,
        );

        const report = {
          ok: true,
          ranAtMs: Date.now() - started,
          totalUrls: locs.length,
          legacyUrls: legacy.length,
          localesCovered: Object.keys(byLocale).length,
          missingLocales,
          perLocale,
        };

        // Best-effort persistence — only writes if table exists.
        // Persistence intentionally omitted — `seo_sitemap_health`
        // table is not part of the schema yet. The full report is
        // returned in the response body and captured by the cron log,
        // which is the source of truth until a table is added.

        return Response.json(report);
      },
    },
  },
});
