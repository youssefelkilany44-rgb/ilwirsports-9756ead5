/**
 * ILWIR Article Autopilot — request-bound recurring worker.
 *
 * Up to ten product AI generation claims per MY date (durably claimed in Postgres), with
 * retries on later dates. No staff click needed for a passing article.
 * Session articles have their existing automatic authoring + IndexNow pipeline.
 *
 * This service publishes source-verified, agent-owned drafts. It must never adopt or rewrite a legacy/owner-written product draft merely because the editor did not set a lock; only agent-owned blocked drafts are eligible for bounded repair.
 * A failed gate leaves an auditable draft with reasons. Publishing a public
 * page does NOT assert that Google indexed it.
 */
import { readArticleSourceBinding, matchesArticleSourceBinding, type ArticleSourceBinding } from "@/lib/article-source-binding.server";
import { recordArticleSkills, reviewNextArticleSkill } from "@/lib/article-skill-runner.server";
import { verifyNextArticlePublication } from "@/lib/article-public-evidence.server";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { buildReadinessReport } from "@/lib/admin-articles.functions";
import { maybeAutoDraftProductArticle, repairExistingProductArticle } from "@/lib/product-article.functions";
import {
  autopilotPolicy,
  productEvidenceReady,
  correctUnverifiedSizingPromises,
  verifiedProductSource,
  hasRecordedSources,
  shouldAutoPublishProduct,
  type AutoArticle,
  type AutoProduct,
} from "@/lib/article-autopilot-policy";
import { fillEmptyArticleMetadata } from "@/lib/article-autofix-safe";
import { readSearchSignals, priorityForProduct, submitArticleSitemap } from "@/lib/article-autopilot-gsc.server";
import { selectEditorialTopics } from "@/lib/article-editorial-opportunities";
import { maintainArticleHeroAssets, type HeroMaintenanceResult } from "@/lib/article-hero-autopilot.server";
import { malaysiaDate, claimDailyArticleSlot } from "@/lib/article-agent-budget.server";
import { rememberArticleDecision, topicKey } from "@/lib/article-agent-memory.server";
import { runWeeklyArticleReport, type AgentWeeklyResult } from "@/lib/article-agent-weekly.server";
import { sha256Hex } from "@/lib/sha256";
import { runEditorialPublishingTick, type EditorialPublishingResult } from "@/lib/article-editorial-autopilot.server";
import { eligibleUnwrittenProductId } from "@/lib/article-product-priority.server";
import { notifySearchEnginesOnArticlePublish } from "@/lib/article-indexing-ping.server";
import { runTrendsAndReflectionPulse, type TrendsReflectionSummary } from "@/lib/article-trends-and-reflection.server";

type Result = { skillReview?: unknown; publicEvidence?: unknown; workflows?: unknown; productEvents?: unknown; trendsReflection?: TrendsReflectionSummary | null; checked: number; published: string[]; blocked: string[]; generated: string[]; budget: string; search: string; sitemap: string; hero: HeroMaintenanceResult | null; weekly: AgentWeeklyResult | null; editorial?: EditorialPublishingResult; memory: { stored: number; unavailable: number } };
type Database = typeof supabaseAdmin;

async function refreshProductDraft(
  db: Database,
  article: AutoArticle & { id: string; updated_at?: string | null; seo_title?: string | null; meta_description?: string | null; excerpt?: string | null },
  dryRun: boolean,
  canonicalEvents = false,
  skillReviewEnabled = false,
): Promise<{ published: string | null; reason: string | null }> {
  if (!article.product_id) return { published: null, reason: "missing_source_product_id" };
  const { data: row, error: sourceError } = await db
    .from("products")
    .select("id,title,slug,description,thumb_url,primary_media,status,is_active,archived_at,catalog_visible,updated_at,product_images(url,position)")
    .eq("id", article.product_id)
    .maybeSingle();
  if (sourceError || !row) return { published: null, reason: "source_product_unavailable" };
  const product = row as AutoProduct;
  const ownership = article.metadata && typeof article.metadata === 'object' && !Array.isArray(article.metadata) ? article.metadata as Record<string,unknown> : {};
  if (ownership.auto !== true || ownership.article_agent !== 'product' || ownership.manual_lock === true) return {published:null,reason:'not_agent_owned'};
  if (!article.updated_at || !product.updated_at) return {published:null,reason:'source_version_unavailable'};
  if (canonicalEvents || skillReviewEnabled || ownership.source_binding_required === true) {
    try {
      const binding = await readArticleSourceBinding(product.id,db);
      if (!binding || ownership.source_binding_required!==true || !matchesArticleSourceBinding(ownership.source_binding,binding)) {
        if (!dryRun && ownership.autopilot_blockers !== 'article_bound_source_changed') {
          const result=await db.from('articles').update({metadata:{...ownership,autopilot_status:'blocked',autopilot_blockers:'article_bound_source_changed'}}).eq('id',article.id).eq('status','draft').eq('updated_at',article.updated_at);
          if(result.error)return {published:null,reason:'article_source_blocker_write_failed'};
        }
        return {published:null,reason:'article_bound_source_changed'};
      }
    } catch {return {published:null,reason:'article_source_binding_unavailable'};}
  }

  // Safe deterministic correction of a known unsourced size-chart promise.
  // No fresh AI charges, no manual/locked content edits, no invented sizing
  // dimensions. Save a private pre-edit snapshot before changing this draft.
  const metaForRepair = article.metadata && typeof article.metadata === "object" && !Array.isArray(article.metadata)
    ? article.metadata as Record<string, unknown> : {};
  if (!dryRun && metaForRepair.auto === true && metaForRepair.article_agent === "product" &&
      metaForRepair.manual_lock !== true && article.updated_at) {
    const existingFaq = Array.isArray(article.faq)
      ? article.faq as Array<{ q: string; a: string }> : [];
    const safe = correctUnverifiedSizingPromises(article.body_md ?? "", existingFaq, product.description ?? "");
    if (safe.changed) {
      const { data: backup, error: backupError } = await db.from("article_agent_revisions" as never)
        .insert({
          article_id: article.id, source_updated_at: article.updated_at,
          revision_reason: "autonomous_fact_repair",
          previous_content: {
            title: article.title, slug: article.slug, body_md: article.body_md,
            faq: article.faq, seo_title: article.seo_title,
            meta_description: article.meta_description, metadata: article.metadata,
            updated_at: article.updated_at,
          },
        } as never).select("id").maybeSingle();
      if (backupError || !backup) return { published: null, reason: "fact_repair_backup_unavailable" };
      const { data: corrected, error: correctionError } = await db.from("articles")
        .update({ body_md: safe.body, faq: safe.faq })
        .eq("id", article.id).eq("status", "draft")
        .eq("updated_at", article.updated_at).eq("product_id", product.id)
        .select("updated_at").maybeSingle();
      if (correctionError || !corrected) {
        return { published: null, reason: "fact_repair_conflict" };
      }
      article = {
        ...article, body_md: safe.body, faq: safe.faq,
        updated_at: corrected.updated_at,
      };
    }
  }

  // A repair can return a missing revision. Never publish or record a review without a CAS version.
  const reviewedVersion = article.updated_at;
  if (!reviewedVersion) return { published: null, reason: "source_version_unavailable" };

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
      } }).eq("id", article.id).eq("status", "draft").eq("product_id", product.id).eq("updated_at", reviewedVersion);
    }
    return { published: null, reason };
  }
  if (dryRun) return { published: null, reason: "dry_run_eligible" };
  let skillReceiptId:string|undefined;
  if (skillReviewEnabled || ownership.article_skill_review_required === true) {
    if(!canonicalEvents)return {published:null,reason:"skill_requires_canonical_source"};
    try {
      const binding=await readArticleSourceBinding(product.id,db);
      if(!binding||!matchesArticleSourceBinding(ownership.source_binding,binding))return {published:null,reason:"article_bound_source_changed"};
      const receipt=await recordArticleSkills(db,{article,product,articleVersion:reviewedVersion,sourceFingerprint:binding.fingerprint});
      if(receipt.state!=="passed"||!receipt.id)return {published:null,reason:"article_skill_"+receipt.state};
      skillReceiptId=receipt.id;
    } catch {return {published:null,reason:"article_skill_unavailable"};}
  }

  const originalMeta = (article.metadata && typeof article.metadata === "object" &&
    !Array.isArray(article.metadata)) ? article.metadata as Record<string, unknown> : {};
  // A passed gate must not carry old failure reasons into the published CMS record.
  // Keep the original metadata immutable and preserve all source/revision receipts.
  const publishMetadata = { ...originalMeta };
  delete publishMetadata.autopilot_blockers;
  const verifiedSource = verifiedProductSource(product);
  if (!verifiedSource) return { published: null, reason: "invalid_product_source_url" };
  // Record a REAL product-source reference. Do not manufacture third-party
  // citations or replace any source references already curated by an editor.
  if (!hasRecordedSources(publishMetadata.sources)) publishMetadata.sources = [verifiedSource];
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
  const update = db.from("articles").update({
    status: "published",
    published_at: new Date().toISOString(),
    country_code: "MY",
    city: "Kuala Lumpur",
    seo_title: repaired.seo_title,
    meta_description: repaired.meta_description,
    metadata: {
      ...publishMetadata,
      enriched: true,
      indexable: true,
      autopilot_status: "published",
      autopilot_checked_at: new Date().toISOString(),
      readiness_score: score,
      product_source_updated_at: product.updated_at,
      ...(skillReceiptId?{article_skill_review_required:true,article_skill_receipt_id:skillReceiptId}:{}),
    },
  }).eq("id", article.id).eq("status", "draft").eq("product_id", product.id).eq("updated_at", reviewedVersion);
  const { data: saved, error } = await update.select("slug").maybeSingle();
  if (error) return { published: null, reason: "publish_write_failed" };
  return saved ? { published: saved.slug, reason: null } : { published: null, reason: "changed_during_review" };
}

export async function runAutopilotTick(
  db: Database = supabaseAdmin,
  env: Record<string, string | undefined> = process.env,
): Promise<Result> {
  const policy = autopilotPolicy(env);
  const out: Result = { checked: 0, published: [], blocked: [], generated: [], budget: "not_used", search: "not_checked", sitemap: "not_requested", hero: null, weekly: null, memory: { stored: 0, unavailable: 0 } };
  // Local durable workflow processing is separately activated, never run during dry-run.
  const { runGrowthWorkflowTick } = await import("@/lib/omni-workflow-runtime.server");
  const workflow = await runGrowthWorkflowTick(db, env, policy.dryRun);
  out.productEvents = workflow.events;
  out.workflows = workflow.workflows;
  const canonicalEvents=env.ILWIR_OMNI_CANONICAL_EVENTS_ENABLED==='1';
  const skillReviewEnabled=env.ILWIR_ARTICLE_SKILL_REVIEW_ENABLED==='1';
  if(skillReviewEnabled&&canonicalEvents&&!policy.dryRun){
    try{const result=await reviewNextArticleSkill(db,env);out.skillReview=result;if(result.state==='review_attempted'||result.state==='receipt_unavailable'){out.budget='deferred_for_skill_review';return out;}}
    catch{out.skillReview={state:'unavailable'};out.budget='deferred_for_skill_review';return out;}
  }
  let publicProbeAttempted=false;
  if(canonicalEvents&&!policy.dryRun){
    try{const result=await verifyNextArticlePublication(db,env);out.publicEvidence=result;publicProbeAttempted=result.state!=='idle'&&result.state!=='unavailable';}
    catch{out.publicEvidence={state:'unavailable'};publicProbeAttempted=true;}
  }
  // Run the weekly summary even if the article source queue is empty. It
  // only targets confirmed admins, never players, and uses weekly DB receipts
  // plus a stable email-provider idempotency key to prevent duplicate mail.
  try { out.weekly = await runWeeklyArticleReport(db, env); }
  catch { out.weekly = { status: "failed", weekStart: null, acceptedByProvider: 0, failed: 1 }; }
  const remember = async (
    kind: "product" | "session" | "review" | "hub" | "research", id: string,
    state: "research" | "deferred" | "draft" | "published" | "withdrawn",
    action: string, reason: string | null, slug?: string,
    keywords?: string[],
  ) => {
    try {
      const key = kind === "research" ? `research:gsc_${sha256Hex(id).slice(0, 18)}` : topicKey(kind, id);
      const status = await rememberArticleDecision({
        key, kind, state, sourceIds: kind === "research" ? [] : [id], action, reason,
        canonicalUrl: slug && /^[a-z0-9-]+$/.test(slug) ? `https://ilwirsports.app/blog/${slug}` : null,
        keywords, retryHours: state === "deferred" ? 24 : null,
      }, db);
      out.memory[status === "stored" ? "stored" : "unavailable"]++;
    } catch { out.memory.unavailable++; }
  };
  // R196: Collect demand once, BEFORE the independent editorial and product
  // lanes. Previously this happened only after the product generation gate;
  // any attempted editorial guide skipped GSC research entirely.
  const searchSignals = await readSearchSignals(env);
  out.search = searchSignals.state === "available"
    ? `available:${searchSignals.keywords.length}_queries`
    : searchSignals.reason;
  if (searchSignals.state === "available") {
    for (const row of selectEditorialTopics(searchSignals.keywords, 3)) {
      await remember("research", row.query, "research", "gsc_topic_observed",
        `intent:${row.intent};sport:${row.sport};next:${row.nextAction};impressions:${row.impressions};clicks:${row.clicks};position:${row.position.toFixed(1)}`,
        undefined, [row.query]);
    }
  }
  // Repair missing hero assets first, independently of the article-writing AI
  // budget. Gallery reuse is free; new illustrative images have a separate
  // durable one-per-day spending claim. Failures remain observable and do not
  // disable the rest of the autonomous publisher.
  try {
    if(!publicProbeAttempted)out.hero = await maintainArticleHeroAssets(db, env);
  } catch (error) {
    out.hero = {
      checked: 0, restored: [], generated: [], failed: ["hero_maintenance_unavailable"], skipped: [],
      budget: "failed",
    };
    console.error("[article-autopilot] hero maintenance failed", error instanceof Error ? error.name : "unknown");
  }
  // R212 product-first lane uses existing authoritative catalog state, NOT
  // raw GSC queries or an extra AI call. A readable manual/legacy product
  // article always prevents re-generation for that source product.
  let urgentProductId: string | null = null;
  if (!policy.dryRun && policy.maxProductsPerTick > 0 &&
      policy.maxAiGenerationsPerDay > 0 && !!env.LOVABLE_API_KEY &&
      out.hero?.budget !== "completed" && out.hero?.budget !== "failed") {
    try { urgentProductId = await eligibleUnwrittenProductId(db, policy.maxAiGenerationsPerDay); }
    catch { urgentProductId = null; }
  }
  // Keep separate paid AI calls sequential across hourly ticks: do not add a
  // long-form guide request to a tick that already spent time generating a hero.
  if (publicProbeAttempted || out.hero?.budget === "completed" || out.hero?.budget === "failed") {
    out.editorial = { state: "deferred_for_hero", slug: null, readiness: null, blockers: [], sitemap: "not_requested", attempted: false };
  } else if (urgentProductId) {
    out.editorial = { state: "deferred_for_product", slug: null, readiness: null,
      blockers: [], sitemap: "not_requested", attempted: false };
  } else {
    try {
      out.editorial = await runEditorialPublishingTick(db, env, globalThis.fetch, searchSignals);
    } catch (error) {
      out.editorial = { state: "failed", slug: null, readiness: null, blockers: ["editorial_lane_unavailable"], sitemap: "not_requested", attempted: false };
      console.error("[article-autopilot] editorial lane unavailable", error instanceof Error ? error.name : "unknown");
    }
  }
  // Durable memory of recent actual publications across all editorial
  // kinds. This observes source-backed CMS receipts; it never turns a draft
  // into a public page or treats noindex content as Google-indexed.
  try {
    const { data: observed, error: observationError } = await db.from("articles")
      .select("id,slug,metadata,product_id,session_id")
      .eq("status", "published").contains("metadata", { auto: true })
      .order("updated_at", { ascending: false }).limit(14);
    if (!observationError) {
      for (const article of observed ?? []) {
        const meta = article.metadata && typeof article.metadata === "object" && !Array.isArray(article.metadata)
          ? article.metadata as Record<string, unknown> : {};
        const kind = article.session_id ? "session"
          : article.product_id ? "product"
          : meta.article_agent === "review" ? "review" : "hub";
        const sourceId = (article.session_id || article.product_id || article.id) as string;
        await remember(kind, sourceId, "published", "verified_cms_publication_observed",
          meta.indexable === false ? "cms_published_but_noindex" : null, article.slug ?? undefined);
      }
    } else out.memory.unavailable++;
  } catch { out.memory.unavailable++; }

  // A product being archived/unpublished must immediately withdraw its
  // *agent-owned* public sales article at the next cron tick. No manually
  // authored post is touched; lifecycle update has its own CAS status guard.
  const { data: liveAuto, error: liveAutoError } = await db.from("articles")
    .select("id,slug,product_id,metadata,updated_at")
    .eq("status", "published")
    .contains("metadata", { auto: true, article_agent: "product" })
    .not("product_id", "is", null)
    .order("updated_at", { ascending: true })
    .limit(80);
  if (liveAutoError) throw new Error("Agent could not verify live linked articles");
  for (const article of liveAuto ?? []) {
    if (!article.product_id) continue;
    const { data: source, error } = await db.from("products")
      .select("id,slug,status,is_active,catalog_visible,archived_at,draft_of,early_access_until")
      .eq("id", article.product_id).maybeSingle();
    if (error) throw new Error("Agent product lifecycle check unavailable");
    const stillSellable = Boolean(source && source.status === "published" &&
      source.is_active && source.catalog_visible && !source.archived_at && !source.draft_of && (!source.early_access_until || Date.parse(source.early_access_until)<=Date.now()) && !["qa-free-dua-card","qa-ramadan-training-plan"].includes(source.slug.trim().toLowerCase()));
    const meta = article.metadata && typeof article.metadata === "object" && !Array.isArray(article.metadata)
      ? article.metadata as Record<string, unknown> : {};
    if(meta.auto!==true||meta.article_agent!=="product"||meta.manual_lock===true)continue;
    let staleBound=false;
    if(stillSellable&&meta.source_binding_required===true){
      try{const current=await readArticleSourceBinding(article.product_id,db);staleBound=current!==null&&!matchesArticleSourceBinding(meta.source_binding,current);}
      catch{out.blocked.push(article.slug+":source_binding_unavailable");continue;}
    }
    if (stillSellable&&!staleBound) {
      // Older successful publications may still carry a stale draft blocker
      // or lack an explicit reference to their LIVE catalog source. Repair
      // only unlocked agent-owned records; never synthesize outside citations.
      const sourceReference = source ? verifiedProductSource(source) : null;
      const needsSource = !!sourceReference && !hasRecordedSources(meta.sources);
      const needsCleanup = typeof meta.autopilot_blockers === "string" || needsSource;
      if (!policy.dryRun && meta.manual_lock !== true &&
          meta.autopilot_status === "published" && needsCleanup) {
        const cleanMeta = { ...meta };
        delete cleanMeta.autopilot_blockers;
        if (needsSource && sourceReference) cleanMeta.sources = [sourceReference];
        const { error: cleanupError } = await db.from("articles")
          .update({ metadata: cleanMeta as never })
          .eq("id", article.id).eq("status", "published")
          .eq("product_id", article.product_id).eq("updated_at", article.updated_at);
        if (cleanupError) out.blocked.push(`${article.slug}:published_metadata_cleanup_failed`);
      }
      continue;
    }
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
          autopilot_status: staleBound?"blocked":"withdrawn_source_unavailable",
          ...(staleBound?{autopilot_blockers:"article_bound_source_changed"}:{}),
          autopilot_checked_at: new Date().toISOString(),
        },
      })
      .eq("id", article.id).eq("status", "published").eq("product_id", article.product_id).eq("updated_at",article.updated_at)
      .select("id").maybeSingle();
    if (withdrawnError) throw new Error("Cannot withdraw orphaned article");
    if (withdrawn) {
      out.blocked.push(`${article.slug}:withdrawn_source_product_not_sellable`);
      await remember("product", article.product_id, "withdrawn", "withdrawn_source_unavailable", "source_not_buyable");
    }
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
    const action = await refreshProductDraft(db, row, policy.dryRun,canonicalEvents,skillReviewEnabled);
    if (action.published) {
      out.published.push(action.published);
      if (row.product_id) await remember("product", row.product_id, "published", "article_auto_published", null, action.published);
      out.sitemap = await submitArticleSitemap(env);
    } else if (action.reason) {
      out.blocked.push(`${row.slug}:${action.reason}`);
      if (row.product_id) await remember("product", row.product_id, "deferred", "source_or_readiness_recheck", action.reason);
    }
  }

  if (policy.maxProductsPerTick === 0 || policy.maxAiGenerationsPerDay === 0) {
    out.budget = "disabled_by_limit";
    return out;
  }
  if (policy.dryRun) {
    out.budget = "dry_run";
    return out;
  }
  if(publicProbeAttempted){out.budget='product_generation_deferred_for_public_probe';return out;}
  if (!env.LOVABLE_API_KEY) {
    out.budget = "ai_gateway_not_configured";
    return out;
  }
  // Never schedule a second paid AI generation after the editor has already
  // attempted a guide on this worker request. Existing grounded product drafts
  // and catalog lifecycle safety checks above still execute normally.
  if (out.editorial?.attempted) {
    out.budget = "product_generation_deferred_for_editorial";
    return out;
  }
  // Never spend a product AI call on the same request as a completed/failed
  // hero generation attempt; this prevents overlapping provider timeouts
  // exceeding the cron limit. Previously only the editorial lane deferred.
  if (out.hero?.budget === "completed" || out.hero?.budget === "failed") {
    out.budget = "product_generation_deferred_for_hero";
    return out;
  }
  // Source discovery is free. Do not claim or consume the daily AI budget
  // until an eligible, not-yet-written product actually exists.
  let finish: (status: "completed" | "skipped" | "failed", detail: string) => Promise<void> = async () => {};
  try {
    // Scan a bounded source window. Never select or publish private/draft products.
    const { data: products, error: sourceError } = await db.from("products")
      .select("id,title,slug,description,status,is_active,archived_at,catalog_visible,thumb_url,primary_media,updated_at,product_images(url,position)")
      .eq("status", "published")
      .eq("is_active", true)
      .eq("catalog_visible", true)
      .is("archived_at", null)
      .order("updated_at", { ascending: false })
      .limit(40);
    if (sourceError) throw new Error("Product source scan failed");
    const catalog=new Map(((products??[]) as AutoProduct[]).map(p=>[p.id,p]));
    if(canonicalEvents){
      const {z}=await import("zod");
      const backfill=await db.rpc("omni_article_backfill_candidates" as never,{p_limit:40} as never);
      const ids=z.array(z.object({product_id:z.string().uuid()})).max(40).safeParse(backfill.data);
      if(backfill.error||!ids.success){out.budget="backfill_authority_unavailable";return out;}
      if(ids.data.length){
        const rows=await db.from("products").select("id,title,slug,description,status,is_active,archived_at,catalog_visible,thumb_url,primary_media,updated_at,product_images(url,position)").in("id",ids.data.map(x=>x.product_id)).eq("status","published").eq("is_active",true).eq("catalog_visible",true).is("archived_at",null);
        if(rows.error){out.budget="backfill_source_unavailable";return out;}
        for(const p of (rows.data??[]) as AutoProduct[])catalog.set(p.id,p);
      }
    }
    // A protected admin MCP planning tool may prioritize a verified public
    // product on the next tick. This affects research order only, never the
    // source, quality, cost or CMS publish gates.
    const { data: plannedSources, error: planError } = await db.from("article_agent_memory" as never)
      .select("topic_key").eq("kind", "product").eq("state", "research")
      .in("last_action", ["owner_priority", "product_published"])
      .order("checked_at", { ascending: false }).limit(20);
    if (planError) out.memory.unavailable++;
    const priority = new Set(((plannedSources ?? []) as Array<{ topic_key: string }>)
      .map((v) => v.topic_key.startsWith("product:") ? v.topic_key.slice(8) : ""));
    let target: AutoProduct | null = null;
    let existingDraftId: string | null = null;
    let targetBinding:ArticleSourceBinding|undefined;
    const candidates = [...catalog.values()].sort((a, b) =>
      (Number(b.id === urgentProductId) - Number(a.id === urgentProductId)) * 2_000_000 +
      (Number(priority.has(b.id)) - Number(priority.has(a.id))) * 1_000_000 +
      priorityForProduct(b.title, searchSignals) - priorityForProduct(a.title, searchSignals));
    for (const product of candidates) {
      existingDraftId=null;
      if (!productEvidenceReady(product).publish) continue;
      const existing = await db.from("articles")
        .select("id,status,metadata").eq("product_id", product.id).limit(1).maybeSingle();
      if (existing.error) throw new Error("Article deduplication read failed");
      if (existing.data) {
        const m = existing.data.metadata && typeof existing.data.metadata === "object" &&
          !Array.isArray(existing.data.metadata) ? existing.data.metadata as Record<string, unknown> : {};
        // Only an already agent-authored, explicitly blocked product draft
        // can be revised, after a version backup. NEVER adopt owner/manual
        // draft content just because a manual_lock field was absent.
        const needsSourceRewrite = existing.data.status === "draft" &&
          m.auto === true && m.article_agent === "product" &&
          m.manual_lock !== true && Number(m.agent_revision_count ?? 0) < 3 &&
          m.autopilot_status === "blocked";
        if (!needsSourceRewrite) continue;
        existingDraftId = existing.data.id;
      }
      if(canonicalEvents||skillReviewEnabled){
        try{const binding=await readArticleSourceBinding(product.id,db);if(!binding)continue;targetBinding=binding;}
        catch{out.blocked.push(product.slug+':source_binding_unavailable');continue;}
      }
      target = product;
      break;
    }
    if (!target) {
      // A later new product is still eligible today. Do not spend an AI slot
      // just because a search returned no source-backed candidate.
      out.budget = "no_sourced_product_candidate";
      return out;
    }
    // The per-day multi-slot UNIQUE claim is the concurrency and spending
    // boundary, not an agent prompt. Each provider attempt consumes a slot,
    // and there are no claims during empty candidate discovery.
    const claim = await claimDailyArticleSlot(db, "product", malaysiaDate(), policy.maxAiGenerationsPerDay);
    if (!claim) {
      out.budget = "daily_generation_limit_reached";
      return out;
    }
    const leaseId = claim.id;
    finish = async (status, detail) => {
      await db.from("article_agent_runs" as never)
        .update({ status, detail: detail.slice(0, 400), finished_at: new Date().toISOString() } as never)
        .eq("id", leaseId);
    };
    const draft = existingDraftId
      ? await repairExistingProductArticle(target.id, existingDraftId, { fromAutopilot: true, sourceBinding:targetBinding })
      : await maybeAutoDraftProductArticle(target.id, { fromAutopilot: true, sourceBinding:targetBinding });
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
      const action = await refreshProductDraft(db, created, policy.dryRun,canonicalEvents,skillReviewEnabled);
      out.checked++;
      if (action.published) {
        out.published.push(action.published);
        await remember("product", target.id, "published", "new_article_published", null, action.published);
        out.sitemap = await submitArticleSitemap(env);
        await notifySearchEnginesOnArticlePublish(
          { slug: action.published, indexNowKey: env.INDEXNOW_KEY, googleAccessToken: env.GOOGLE_INDEXING_ACCESS_TOKEN },
        ).catch(() => {});
      } else if (action.reason) {
        out.blocked.push(`${draft.slug}:${action.reason}`);
        await remember("product", target.id, "deferred", "generated_draft_needs_correction", action.reason);
      }
    }
    if (!policy.dryRun && env.ILWIR_TRENDS_REFLECTION_ENABLED !== "0") {
      out.trendsReflection = await runTrendsAndReflectionPulse(db, env).catch(() => null);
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
