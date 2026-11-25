import type { ArticleRpcResult } from "@/lib/article-rpc-result";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { evaluateArticleSkills, type ArticleSkillInput } from "@/lib/article-skill-registry";
import {
  readArticleSourceBinding,
  matchesArticleSourceBinding,
} from "@/lib/article-source-binding.server";
import type { AutoArticle, AutoProduct } from "@/lib/article-autopilot-policy";
import { requestArticleEvidenceReview } from "@/lib/article-independent-review.server";
import { reviewEditorialClaim } from "@/lib/article-editorial-review.server";
import { articleStageFits, type ArticlePipelineWork } from "@/lib/article-pipeline-policy";
import { startArticleProviderAttempt } from "@/lib/article-agent-budget.server";
import {
  prepareArticleRuntimeEvidence,
  readArticleRuntimeEvidence,
} from "@/lib/article-runtime-evidence.server";
import type { RuntimeDraft } from "@/lib/article-runtime-policy";

type DB = typeof supabaseAdmin;
export async function recordArticleSkills(
  db: DB,
  input: ArticleSkillInput,
  work?: ArticlePipelineWork,
): Promise<{ state: string; id?: string; fingerprint?: string }> {
  if (work?.runtimeEnabled) {
    try {
      input = {
        ...input,
        runtime: await prepareArticleRuntimeEvidence(
          db,
          { ...input.article, updated_at: input.articleVersion } as RuntimeDraft,
          work,
        ),
      };
    } catch {
      return { state: "runtime_evidence_unavailable" };
    }
  }
  const report = evaluateArticleSkills(input);
  const r: ArticleRpcResult = await db.rpc(
    "omni_article_skill_enqueue" as never,
    {
      p_article: input.article.id,
      p_version: input.articleVersion,
      p_fingerprint: report.fingerprint,
      p_source: input.sourceFingerprint,
      p_report: report,
    } as never,
  );
  if (r.error || !r.data) return { state: "unavailable" };
  const row = r.data as { state: string; id?: string; fingerprint?: string };
  return row.fingerprint === report.fingerprint ? row : { state: "stale" };
}
export async function requestIndependentArticleReview(
  input: ArticleSkillInput,
  key: string,
  request: typeof fetch = fetch,
  beforeProvider?: () => Promise<void>,
) {
  return requestArticleEvidenceReview(
    {
      article: {
        title: input.article.title,
        body: input.article.body_md,
        faq: input.article.faq,
        excerpt: input.article.excerpt,
        seoTitle: input.article.seo_title,
        description: input.article.meta_description,
      },
      catalog: {
        title: input.product.title,
        description: input.product.description,
        slug: input.product.slug,
      },
      ...(input.runtime ? { runtimeReview: input.runtime } : {}),
    },
    key,
    request,
    beforeProvider,
  );
}
export async function reviewNextArticleSkill(
  db: DB,
  env: Record<string, string | undefined>,
  request: typeof fetch = fetch,
  work?: ArticlePipelineWork,
) {
  if (!env.LOVABLE_API_KEY) return { state: "unavailable", reason: "review_gateway_missing" };
  if (!articleStageFits(work, 30000)) return { state: "deferred", reason: "tick_time_budget" };
  const claim: ArticleRpcResult = work
    ? await db.rpc(
        "omni_article_pipeline_skill_claim" as never,
        { p_pipeline_lease: work.lease } as never,
      )
    : await db.rpc("omni_article_skill_claim" as never, {} as never);
  if (claim.error) return { state: "unavailable", reason: "review_claim_failed" };
  if (!claim.data) return { state: "idle" };
  const row = claim.data as {
    id: string;
    article_id: string;
    article_version: string;
    source_fingerprint: string;
    fingerprint: string;
    lease_token: string;
    budget_run_id: string;
    registry_version: string;
  };
  if (work && row.registry_version === "2.0.0")
    return reviewEditorialClaim(db, row, work, env.LOVABLE_API_KEY, request);
  let state = "failed",
    review: Record<string, unknown> = { reason: "review_failed" };
  try {
    const a = await db
      .from("articles")
      .select(
        "id,status,title,slug,body_md,hero_url,author_name,faq,metadata,product_id,updated_at,excerpt,seo_title,meta_description",
      )
      .eq("id", row.article_id)
      .maybeSingle();
    if (a.error) throw new Error("article_read_failed");
    const article = a.data;
    if (
      !article ||
      article.status !== "draft" ||
      !article.product_id ||
      !article.updated_at ||
      Date.parse(article.updated_at) !== Date.parse(row.article_version)
    ) {
      state = "stale";
    } else {
      const binding = await readArticleSourceBinding(article.product_id, db);
      const p = await db
        .from("products")
        .select(
          "id,title,slug,description,thumb_url,primary_media,status,is_active,archived_at,catalog_visible,updated_at,product_images(url,position)",
        )
        .eq("id", article.product_id)
        .maybeSingle();
      if (p.error) throw new Error("product_read_failed");
      const m = article.metadata as Record<string, unknown> | null;
      if (
        !binding ||
        !p.data ||
        m?.auto !== true ||
        m.article_agent !== "product" ||
        m.manual_lock === true ||
        !matchesArticleSourceBinding(m.source_binding, binding) ||
        binding.fingerprint !== row.source_fingerprint
      ) {
        state = "stale";
      } else {
        const runtime = await readArticleRuntimeEvidence(
          db,
          article as RuntimeDraft,
          work?.runtimeEnabled === true,
        );
        const input = {
          article: article as AutoArticle,
          product: p.data as AutoProduct,
          articleVersion: article.updated_at,
          sourceFingerprint: binding.fingerprint,
          runtime,
        };
        const evaluated = evaluateArticleSkills(input);
        if (evaluated.fingerprint !== row.fingerprint || !evaluated.pass) {
          state = "stale";
        } else {
          const verdict = await requestIndependentArticleReview(
            input,
            env.LOVABLE_API_KEY,
            request,
            work ? () => startArticleProviderAttempt(db, work, row.budget_run_id) : undefined,
          );
          review = verdict;
          const after = await readArticleSourceBinding(article.product_id, db);
          const latest = await db
            .from("products")
            .select(
              "id,title,slug,description,thumb_url,primary_media,status,is_active,archived_at,catalog_visible,updated_at,product_images(url,position)",
            )
            .eq("id", article.product_id)
            .maybeSingle();
          if (latest.error) throw new Error("product_read_failed");
          const newestArticle = await db
            .from("articles")
            .select(
              "id,status,title,slug,body_md,hero_url,author_name,faq,metadata,product_id,updated_at,excerpt,seo_title,meta_description",
            )
            .eq("id", row.article_id)
            .maybeSingle();
          if (newestArticle.error) throw new Error("article_read_failed");
          const freshRuntime = newestArticle.data
            ? await readArticleRuntimeEvidence(
                db,
                newestArticle.data as RuntimeDraft,
                work?.runtimeEnabled === true,
              )
            : undefined;
          const fresh =
            latest.data &&
            newestArticle.data &&
            newestArticle.data.updated_at &&
            newestArticle.data.status === "draft" &&
            newestArticle.data.product_id === article.product_id
              ? evaluateArticleSkills({
                  ...input,
                  article: newestArticle.data as AutoArticle,
                  articleVersion: newestArticle.data.updated_at,
                  product: latest.data as AutoProduct,
                  runtime: freshRuntime,
                })
              : null;
          state =
            !after ||
            !matchesArticleSourceBinding(binding, after) ||
            !fresh?.pass ||
            fresh.fingerprint !== row.fingerprint
              ? "stale"
              : verdict.score >= 90 &&
                  !verdict.critical.length &&
                  !verdict.quality.length &&
                  (!verdict.runtime ||
                    (!verdict.runtime.styleFlags.length &&
                      verdict.runtime.sourceCoverage === "supported"))
                ? "passed"
                : "rejected";
        }
      }
    }
  } catch {
    state = "failed";
    review = { reason: "review_failed" };
  }
  const finished: ArticleRpcResult = await db.rpc(
    (work ? "omni_article_pipeline_skill_finish" : "omni_article_skill_finish") as never,
    { p_id: row.id, p_lease: row.lease_token, p_state: state, p_review: review } as never,
  );
  return finished.error
    ? { state: "receipt_unavailable" }
    : { state: "review_attempted", receipt: finished.data };
}
