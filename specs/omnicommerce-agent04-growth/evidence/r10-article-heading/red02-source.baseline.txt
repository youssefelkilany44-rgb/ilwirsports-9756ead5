import type { ArticleRpcResult } from "@/lib/article-rpc-result";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { canonicalBlogSitemapUrls } from "@/lib/seo-index-monitor-policy";
import { parseHtmlSeoAudit } from "@/lib/mcp/tools/seo-route-audit";
import { submitArticleSitemap } from "@/lib/article-autopilot-gsc.server";
import type { ArticlePipelineWork } from "@/lib/article-pipeline-policy";
const ORIGIN = "https://ilwirsports.app";
const MAX = 1_500_000;
async function boundedText(response: Response) {
  if (!response.body) throw new Error("empty_response");
  const reader = response.body.getReader(),
    decoder = new TextDecoder();
  let size = 0,
    text = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX) throw new Error("response_too_large");
      text += decoder.decode(value, { stream: true });
    }
    return text + decoder.decode();
  } finally {
    await reader.cancel().catch(() => undefined);
  }
}
const normalize = (s: string) =>
  s
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&(?:quot|#34);/gi, '"')
    .replace(/&(?:apos|#39|#x27);/gi, "'")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
export async function observeArticlePublicEvidence(
  slug: string,
  title: string,
  request: typeof fetch = fetch,
  expectedHero?: string,
) {
  if (!/^[a-z0-9][a-z0-9-]{0,159}$/.test(slug)) throw new Error("invalid_article_slug");
  const url = ORIGIN + "/blog/" + slug;
  const result = {
    url,
    http_status: null as number | null,
    canonical: null as string | null,
    article_heading: false,
    article_schema: false,
    meta_description: false,
    hero_observed: false,
    noindex: null as boolean | null,
    sitemap_http_status: null as number | null,
    sitemap_member: null as boolean | null,
    verified: false,
    reason: "unavailable",
  };
  const options = {
    redirect: "manual" as const,
    signal: AbortSignal.timeout(5000),
    headers: { accept: "text/html,application/xml", "cache-control": "no-cache" },
  };
  await Promise.all([
    (async () => {
      try {
        const res = await request(url, options);
        result.http_status = res.status;
        if (res.status !== 200 || !res.headers.get("content-type")?.includes("text/html")) return;
        const html = await boundedText(res),
          audit = parseHtmlSeoAudit(url, res.status, html);
        result.canonical = audit.canonical;
        result.article_heading = [...html.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)].some(
          (m) => normalize(m[1]) === normalize(title),
        );
        result.article_schema = audit.json_ld_types.some((t) =>
          ["Article", "BlogPosting", "NewsArticle"].includes(t),
        );
        result.meta_description = Boolean(audit.meta_description);
        result.hero_observed =
          !!expectedHero &&
          [...html.matchAll(/<img\b[^>]*\bsrc=["']([^"']+)["']/gi)].some((match) => {
            try {
              return new URL(match[1].replace(/&amp;/gi, "&"), ORIGIN).href === expectedHero;
            } catch {
              return false;
            }
          });
        result.noindex =
          audit.noindex || /\bnone\b/i.test(audit.robots ?? "") || /noindex|\bnone\b/i.test(res.headers.get("x-robots-tag") ?? "");
      } catch {
        /* report unknown */
      }
    })(),
    (async () => {
      try {
        const res = await request(ORIGIN + "/sitemap-articles.xml", options);
        result.sitemap_http_status = res.status;
        if (res.status !== 200) return;
        const xml = await boundedText(res);
        if (!/<urlset\b/.test(xml) || !/<\/urlset>\s*$/.test(xml)) return;
        result.sitemap_member = canonicalBlogSitemapUrls([xml]).includes(url);
      } catch {
        /* report unknown */
      }
    })(),
  ]);
  result.verified =
    result.http_status === 200 &&
    result.canonical === url &&
    result.article_heading &&
    result.article_schema &&
    result.meta_description &&
    result.noindex === false &&
    result.sitemap_member === true &&
    (!expectedHero || result.hero_observed);
  result.reason = result.verified
    ? "public_render_and_sitemap_observed"
    : "public_render_or_sitemap_not_verified";
  return result;
}
type ArticlePublicationVerification =
  | { state: "unavailable" | "idle" | "receipt_unavailable" }
  | { state: "observed"; receipt: unknown };

export async function verifyNextArticlePublication(
  db = supabaseAdmin,
  env = process.env,
  work?: ArticlePipelineWork,
): Promise<ArticlePublicationVerification> {
  const { data, error }: ArticleRpcResult = work
    ? await db.rpc("omni_article_pipeline_next_public_probe" as never, { p_lease: work.lease } as never)
    : await db.rpc("omni_article_next_public_probe" as never, {} as never);
  if (error) return { state: "unavailable" };
  // Historic product observations remain independent of the new first-publish
  // denominator. An old CMS receipt must never become a new daily publication.
  if (!data) return work ? verifyNextArticlePublication(db, env) : { state: "idle" };
  const job = data as { id: string; slug: string; title: string; attempt: number; lease?: string; hero_url?: string };
  const evidence = await observeArticlePublicEvidence(job.slug, job.title, globalThis.fetch, job.hero_url);
  const submission = evidence.verified ? await submitArticleSitemap(env) : "not_requested";
  const saved: ArticleRpcResult = await db.rpc(
    (work ? "omni_article_pipeline_record_public_probe" : "omni_article_record_public_probe") as never,
    {
      p_id: job.id,
      p_attempt: job.attempt,
      ...(work ? { p_lease: job.lease } : {}),
      p_evidence: { ...evidence, sitemap_submission: submission },
    } as never,
  );
  return saved.error
    ? { state: "receipt_unavailable" }
    : { state: "observed", receipt: saved.data };
}
