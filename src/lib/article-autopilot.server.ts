/**
 * ILWIR Article Autopilot — request-bound recurring worker.
 *
 * One product AI generation per MY date (durably claimed in Postgres), with
 * retries on later dates. No staff click needed for a passing article.
 * Session articles have their existing automatic authoring + IndexNow pipeline.
 *
 * This service ONLY publishes marked agent-owned drafts, never manual content.
 * A failed gate leaves an auditable draft with reasons. Publishing a public
 * page does NOT assert that Google indexed it.
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { buildReadinessReport } from "@/lib/admin-articles.functions";
import { maybeAutoDraftProductArticle } from "@/lib/product-article.functions";
import {
  autopilotPolicy,
  productEvidenceReady,
  shouldAutoPublishProduct,
  type AutoArticle,
  type AutoProduct,
} from "@/lib/article-autopilot-policy";
import { fillEmptyArticleMetadata } from "@/lib/article-autofix-safe";
import { readSearchSignals, priorityForProduct, submitArticleSitemap } from "@/lib/article-autopilot-gsc.server";
import { maintainArticleHeroAssets, type HeroMaintenanceResult } from "@/lib/article-hero-autopilot.server";

type Result = { checked: number; published: string[]; blocked: string[]; generated: string[]; budget: string; search: string; sitemap: string; hero: HeroMaintenanceResult | null };
type Database = typeof supabaseAdmin;

async function refreshProductDraft(
  db: Database,
  article: AutoArticle & { id: string; updated_at?: string | null; seo_title?: string | null; meta_description?: string | null; excerpt?: string | null },
  dryRun: boolean,
): Promise<{ published: string | null; reason: string | null }> {
  if (!article.product_id) return { published: null, reason: "missing_source_product_id" };
  const { data: row, error: sourceError } = await db
    .from("products")
    .select("id,title,slug,description,thumb_url,primary_media,status,is_active,archived_at,catalog_visible,product_images(url,position)")
    .eq("id", article.product_id)
    .maybeSingle();
  if (sourceError || !row) return { published: null, reason: "source_product_unavailable" };
  const product = row as AutoProduct;

  // The server readiness checks already consult original content and live links.
  // This read does not mutate or fabricate any fact.
  let score = 0;
  try {
    const check = await buildReadinessReport({
      id: article.id,
      slug: article.slug ?? null,
      title: article.title ?? null,
      body_md: article.body_md ?? null,
      hero_url: article.hero_url ?? null,
      author_name: article.author_name ?? null,
      faq: Array.isArray(article.faq) ? article.faq as Array<{ q: string; a: string }> : [],
      sport_slug: "store",
      country_code: "MY",
      city: "Kuala Lumpur",
    });
    score = check.score;
    if (check.verdict === "block") score = Math.min(score, 59);
  } catch {
    return { published: null, reason: "readiness_check_unavailable" };
  }

  const decision = shouldAutoPublishProduct(article, product, score);
  if (!decision.publish) {
    const reason = decision.reasons.join(",");
    if (!dryRun && (article.metadata as Record<string, unknown> | null)?.autopilot_blockers !== reason) {
      const meta = article.metadata && typeof article.metadata === "object" && !Array.isArray(article.metadata)
        ? article.metadata as Record<string, unknown> : {};
      // Blocked items are rechecked on later ticks, not perpetually retried
      // as the oldest article and not silently dropped from the admin ledger.
      await db.from("articles").update({ metadata: {
        ...meta, autopilot_status: "blocked", autopilot_blockers: reason,
        autopilot_checked_at: new Date().toISOString(),
      } }).eq("id", article.id).eq("status", "draft").eq("product_id", product.id);
    }
    return { published: null, reason };
  }
  if (dryRun) return { published: null, reason: "dry_run_eligible" };

  const originalMeta = (article.metadata && typeof article.metadata === "object" &&
    !Array.isArray(article.metadata)) ? article.metadata as Record<string, unknown> : {};
  const repaired = fillEmptyArticleMetadata({
    title: article.title ?? "",
    slug: article.slug ?? null,
    excerpt: article.excerpt ?? null,
    body_md: article.body_md ?? "",
    seo_title: article.seo_title ?? null,
    meta_description: article.meta_description ?? null,
    faq: Array.isArray(article.faq) ? article.faq as Array<{ q: string; a: string }> : null,
  });
  // Compare-and-swap protects against racing editor changes. The agent can
  // auto-fix EMPTY metadata on its OWN content, never rewrite existing prose.
  let update = db.from("articles").update({
    status: "published",
    published_at: new Date().toISOString(),
    country_code: "MY",
    city: "Kuala Lumpur",
    seo_title: repaired.seo_title,
    meta_description: repaired.meta_description,
    metadata: {
      ...originalMeta,
      enriched: true,
      indexable: true,
      autopilot_status: "published",
      autopilot_checked_at: new Date().toISOString(),
      readiness_score: score,
    },
  }).eq("id", article.id).eq("status", "draft").eq("product_id", product.id);
  if (article.updated_at) update = update.eq("updated_at", article.updated_at);
  const { data: saved, error } = await update.select("slug").maybeSingle();
  if (error) return { published: null, reason: "publish_write_failed" };
  return saved ? { published: saved.slug, reason: null } : { published: null, reason: "changed_during_review" };
}

export async function runAutopilotTick(
  db: Database = supabaseAdmin,
  env: Record<string, string | undefined> = process.env,
): Promise<Result> {
  const policy = autopilotPolicy(env);
  const out: Result = { checked: 0, published: [], blocked: [], generated: [], budget: "not_used", search: "not_checked", sitemap: "not_requested", hero: null };
  // Repair missing hero assets first, independently of the article-writing AI
  // budget. Gallery reuse is free; new illustrative images have a separate
  // durable one-per-day spending claim. Failures remain observable and do not
  // disable the rest of the autonomous publisher.
  try {
    out.hero = await maintainArticleHeroAssets(db, env);
  } catch (error) {
    out.hero = {
      checked: 0, restored: [], generated: [], failed: ["hero_maintenance_unavailable"], skipped: [],
      budget: "failed",
    };
    console.error("[article-autopilot] hero maintenance failed", error instanceof Error ? error.name : "unknown");
  }
  // A product being archived/unpublished must immediately withdraw its
  // *agent-owned* public sales article at the next cron tick. No manually
  // authored post is touched; lifecycle update has its own CAS status guard.
  const { data: liveAuto, error: liveAutoError } = await db.from("articles")
    .select("id,slug,product_id,metadata")
    .eq("status", "published")
    .contains("metadata", { auto: true, article_agent: "product" })
    .not("product_id", "is", null)
    .order("updated_at", { ascending: true })
    .limit(80);
  if (liveAutoError) throw new Error("Agent could not verify live linked articles");
  for (const article of liveAuto ?? []) {
    if (!article.product_id) continue;
    const { data: source, error } = await db.from("products")
      .select("id,status,is_active,catalog_visible,archived_at")
      .eq("id", article.product_id).maybeSingle();
    if (error) throw new Error("Agent product lifecycle check unavailable");
    const stillSellable = Boolean(source && source.status === "published" &&
      source.is_active && source.catalog_visible && !source.archived_at);
    if (stillSellable) continue;
    const meta = article.metadata && typeof article.metadata === "object" && !Array.isArray(article.metadata)
      ? article.metadata as Record<string, unknown> : {};
    if (meta.manual_lock === true) continue;
    if (policy.dryRun) {
      out.blocked.push(`${article.slug}:source_product_no_longer_sellable_dry_run`);
      continue;
    }
    const { data: withdrawn, error: withdrawnError } = await db.from("articles")
      .update({
        status: "draft",
        published_at: null,
        metadata: {
          ...meta,
          indexable: false,
          enriched: false,
          autopilot_status: "withdrawn_source_unavailable",
          autopilot_checked_at: new Date().toISOString(),
        },
      })
      .eq("id", article.id).eq("status", "published").eq("product_id", article.product_id)
      .select("id").maybeSingle();
    if (withdrawnError) throw new Error("Cannot withdraw orphaned article");
    if (withdrawn) out.blocked.push(`${article.slug}:withdrawn_source_product_not_sellable`);
  }

  // Publish previously grounded agent-owned drafts with no further AI cost.
  if (policy.maxProductsPerTick === 0) {
    out.budget = "disabled_by_limit";
    return out;
  }
  const { data: pending, error: pendingError } = await db.from("articles")
    .select("id,status,title,slug,body_md,excerpt,seo_title,meta_description,hero_url,author_name,faq,metadata,product_id,updated_at")
    .eq("status", "draft")
    .contains("metadata", { auto: true, article_agent: "product" })
    .order("updated_at", { ascending: true })
    .limit(policy.maxProductsPerTick);
  if (pendingError) throw new Error("Agent could not inspect pending product articles");
  for (const row of pending ?? []) {
    out.checked++;
    const action = await refreshProductDraft(db, row, policy.dryRun);
    if (action.published) {
      out.published.push(action.published);
      out.sitemap = await submitArticleSitemap(env);
    } else if (action.reason) out.blocked.push(`${row.slug}:${action.reason}`);
  }

  if (policy.maxProductsPerTick === 0 || policy.maxAiGenerationsPerDay === 0) {
    out.budget = "disabled_by_limit";
    return out;
  }
  if (policy.dryRun) {
    out.budget = "dry_run";
    return out;
  }
  if (!env.LOVABLE_API_KEY) {
    out.budget = "ai_gateway_not_configured";
    return out;
  }
  // Source discovery is free. Do not claim or consume the daily AI budget
  // until an eligible, not-yet-written product actually exists.
  let finish: (status: "completed" | "skipped" | "failed", detail: string) => Promise<void> = async () => {};
  try {
    // Scan a bounded source window. Never select or publish private/draft products.
    const signals = await readSearchSignals(env);
    out.search = signals.state === "available" ? `available:${signals.keywords.length}_queries` : signals.reason;
    const { data: products, error: sourceError } = await db.from("products")
      .select("id,title,slug,description,status,is_active,archived_at,catalog_visible,thumb_url,primary_media,product_images(url,position)")
      .eq("status", "published")
      .eq("is_active", true)
      .eq("catalog_visible", true)
      .is("archived_at", null)
      .order("updated_at", { ascending: false })
      .limit(40);
    if (sourceError) throw new Error("Product source scan failed");
    let target: AutoProduct | null = null;
    const candidates = [...((products ?? []) as AutoProduct[])].sort((a, b) =>
      priorityForProduct(b.title, signals) - priorityForProduct(a.title, signals));
    for (const product of candidates) {
      if (!productEvidenceReady(product).publish) continue;
      const existing = await db.from("articles").select("id")
        .eq("product_id", product.id).limit(1).maybeSingle();
      if (existing.error) throw new Error("Article deduplication read failed");
      if (existing.data) continue;
      target = product;
      break;
    }
    if (!target) {
      // A later new product is still eligible today. Do not spend an AI slot
      // just because a search returned no source-backed candidate.
      out.budget = "no_sourced_product_candidate";
      return out;
    }
    const mytParts = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Kuala_Lumpur", year: "numeric", month: "2-digit", day: "2-digit",
    }).formatToParts(new Date());
    const part = (type: string) => mytParts.find((p) => p.type === type)?.value ?? "";
    const day = `${part("year")}-${part("month")}-${part("day")}`;
    // Durable UNIQUE(day,kind) claim occurs only when the provider is about
    // to be charged, never for empty discovery. Fail closed if ledger fails.
    let { data: lease, error: leaseError } = await db
      .from("article_agent_runs" as never)
      .insert({ run_day: day, kind: "product", status: "claimed" } as never)
      .select("id").maybeSingle();
    if (leaseError?.code === "23505") {
      // Older schedulers reserved a day even when NO product qualified. Their
      // "skipped" receipt means no AI provider was charged. Reclaim this slot
      // only through an atomic compare-and-swap; never reclaim spent/claimed
      // or failed runs. Two cron requests cannot both acquire the same row.
      const prior = await db.from("article_agent_runs" as never)
        .update({ status: "claimed", claimed_at: new Date().toISOString(), finished_at: null, detail: null } as never)
        .eq("run_day", day).eq("kind", "product").eq("status", "skipped")
        .select("id").maybeSingle();
      if (prior.error) throw new Error("Cannot safely reclaim unspent daily AI budget");
      lease = prior.data as typeof lease;
      leaseError = null;
    }
    if (leaseError) throw new Error("Cannot acquire article agent spending ledger");
    if (!lease) {
      out.budget = "daily_generation_already_claimed";
      return out;
    }
    const leaseId = (lease as { id: string }).id;
    finish = async (status, detail) => {
      await db.from("article_agent_runs" as never)
        .update({ status, detail: detail.slice(0, 400), finished_at: new Date().toISOString() } as never)
        .eq("id", leaseId);
    };
    const draft = await maybeAutoDraftProductArticle(target.id, { fromAutopilot: true });
    if (!draft.created) {
      out.budget = "generation_skipped";
      out.blocked.push(`${target.slug}:${draft.reason}`);
      await finish("failed", draft.reason);
      return out;
    }
    out.generated.push(draft.slug);
    const { data: created } = await db.from("articles")
      .select("id,status,title,slug,body_md,excerpt,seo_title,meta_description,hero_url,author_name,faq,metadata,product_id,updated_at")
      .eq("product_id", target.id).eq("slug", draft.slug).maybeSingle();
    if (created) {
      const action = await refreshProductDraft(db, created, policy.dryRun);
      out.checked++;
      if (action.published) {
        out.published.push(action.published);
        out.sitemap = await submitArticleSitemap(env);
      } else if (action.reason) out.blocked.push(`${draft.slug}:${action.reason}`);
    }
    out.budget = "generation_complete";
    await finish("completed", JSON.stringify({ generated: out.generated, published: out.published, blocked: out.blocked }));
  } catch (error) {
    out.budget = "failed";
    await finish("failed", error instanceof Error ? error.message : "unknown_failure");
    throw error;
  }
  return out;
}
