import type { ArticleRpcResult } from "@/lib/article-rpc-result";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { articleStageFits, type ArticlePipelineWork } from "@/lib/article-pipeline-policy";
import { reviewedEditorialAuthorities } from "@/lib/article-editorial-authority";
import { sha256Hex } from "@/lib/sha256";
import {
  ARTICLE_RUNTIME_VERSION,
  articleRuntimeLinks,
  buildArticleRuntimeReport,
  runtimeCanonicalLink,
  runtimeInputDigest,
  type ArticleRuntimeReport,
  type RuntimeDraft,
  type RuntimeInventory,
  type RuntimeSource,
} from "@/lib/article-runtime-policy";

type Db = typeof supabaseAdmin;
type Context = {
  enabled: boolean;
  current: boolean;
  kind: "product" | "hub";
  canonicalProduct: string | null;
  sourceCurrent: boolean;
  heroApproved: boolean;
  inventory: RuntimeInventory;
  cached: ArticleRuntimeReport | null;
};
const MAX_BYTES = 160_000;

async function boundedSourceText(response: Response) {
  const reader = response.body?.getReader();
  if (!reader) throw new Error("article_source_body_missing");
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.byteLength;
      if (size > MAX_BYTES) throw new Error("article_source_body_limit");
      chunks.push(part.value);
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const part of chunks) {
    bytes.set(part, offset);
    offset += part.byteLength;
  }
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}

/** Approved GET only: no credentials, redirects, arbitrary host or installer. */
export async function fetchArticleRuntimeSource(
  url: string,
  allowed: ReadonlySet<string>,
  kind: RuntimeSource["kind"],
  scope: string,
  request: typeof fetch = fetch,
  now = new Date(),
): Promise<RuntimeSource> {
  if (!allowed.has(url) || runtimeCanonicalLink(url) !== url)
    throw new Error("article_source_not_approved");
  const response = await request(url, {
    method: "GET",
    redirect: "manual",
    credentials: "omit",
    headers: { Accept: "text/html,text/plain;q=0.9" },
    signal: AbortSignal.timeout(4000),
  });
  if (response.status !== 200 || (response.url && response.url !== url))
    throw new Error("article_source_not_direct_200");
  const contentType = response.headers.get("content-type") ?? "";
  if (!/^text\/(html|plain)(?:;|$)/i.test(contentType))
    throw new Error("article_source_type_unverified");
  const declaredSize = Number(response.headers.get("content-length"));
  if (Number.isFinite(declaredSize) && declaredSize > MAX_BYTES)
    throw new Error("article_source_body_limit");
  const raw = await boundedSourceText(response);
  const content =
    raw.match(/<(?:main|article)\b[^>]*>([\s\S]*?)<\/(?:main|article)\s*>/i)?.[1] ?? raw;
  const text = content
    .replace(
      /<(script|style|noscript|svg|template|nav|header|footer|form)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,
      " ",
    )
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&(?:nbsp|amp|lt|gt|quot|#39);/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (text.length < 100) throw new Error("article_source_readable_evidence_missing");
  // Private review context only; published content never copies this excerpt.
  return {
    url,
    observedAt: now.toISOString(),
    digest: sha256Hex(raw),
    excerpt: text.slice(0, 900),
    scope: scope.slice(0, 300),
    kind,
    status: 200,
  };
}

export async function prepareArticleRuntimeEvidence(
  db: Db,
  article: RuntimeDraft,
  work: ArticlePipelineWork | undefined,
  request: typeof fetch = fetch,
): Promise<ArticleRuntimeReport | undefined> {
  if (!work?.runtimeEnabled) return undefined;
  const response: ArticleRpcResult = await db.rpc(
    "omni_article_runtime_context" as never,
    { p_article: article.id, p_version: article.updated_at } as never,
  );
  if (response.error || !response.data) throw new Error("article_runtime_context_unavailable");
  const context = response.data as Context;
  if (!context.enabled || !context.current)
    throw new Error("article_runtime_policy_or_revision_unavailable");
  const inputDigest = runtimeInputDigest(article);
  if (
    context.cached?.version === ARTICLE_RUNTIME_VERSION &&
    context.cached.inputDigest === inputDigest
  )
    return context.cached;
  if (!articleStageFits(work, 18_000)) throw new Error("article_runtime_tick_time_budget");
  const authorities = [
    ...reviewedEditorialAuthorities("futsal"),
    ...reviewedEditorialAuthorities("football"),
  ];
  const authorityMap = new Map(authorities.map((s) => [s.url, s]));
  const internal = new Set(context.inventory.internalLinks);
  const allowed = new Set([...internal, ...authorityMap.keys()]);
  const canonicalProduct = context.canonicalProduct
    ? runtimeCanonicalLink(context.canonicalProduct)
    : null;
  const extracted = articleRuntimeLinks(article.body_md ?? "");
  const requested = [
    ...new Set(
      extracted.links
        .map(runtimeCanonicalLink)
        .filter((url): url is string => !!url && !url.startsWith("#") && url !== canonicalProduct),
    ),
  ];
  const sources: RuntimeSource[] = [];
  // Refuse an oversized source set rather than silently validate a prefix.
  if (requested.length <= 4)
    for (const url of requested) {
      if (!allowed.has(url)) continue;
      const authority = authorityMap.get(url);
      const prefetched = work.researchSources?.find(
        (s) => s.url === url && Date.now() - Date.parse(s.observedAt) < 60_000,
      );
      if (prefetched) {
        sources.push(prefetched);
        continue;
      }
      try {
        sources.push(
          await fetchArticleRuntimeSource(
            url,
            allowed,
            authority ? "reviewed_authority" : "internal_route",
            authority?.scope ??
              "Public ILWIR navigation only; no venue, price, attendance, medical or regulation claim follows from this route.",
            request,
          ),
        );
      } catch {
        /* Missing evidence remains an explicit blocking source stage. */
      }
    }
  const report = buildArticleRuntimeReport(article, context.inventory, sources, {
    kind: context.kind,
    canonicalProduct: context.canonicalProduct ?? undefined,
    sourceCurrent: context.sourceCurrent,
    heroApproved: context.heroApproved,
  });
  const saved: ArticleRpcResult = await db.rpc(
    "omni_article_runtime_record" as never,
    {
      p_lease: work.lease,
      p_article: article.id,
      p_version: article.updated_at,
      p_report: report,
    } as never,
  );
  if (saved.error || saved.data !== true) throw new Error("article_runtime_receipt_unavailable");
  return report;
}

export async function readArticleRuntimeEvidence(
  db: Db,
  article: RuntimeDraft,
  required: boolean,
): Promise<ArticleRuntimeReport | undefined> {
  if (!required) return undefined;
  const response: ArticleRpcResult = await db.rpc(
    "omni_article_runtime_context" as never,
    { p_article: article.id, p_version: article.updated_at } as never,
  );
  const context = response.data as Context | null;
  if (
    response.error ||
    !context?.enabled ||
    !context.current ||
    context.cached?.version !== ARTICLE_RUNTIME_VERSION ||
    context.cached.inputDigest !== runtimeInputDigest(article)
  )
    throw new Error("article_runtime_receipt_stale");
  return context.cached;
}
