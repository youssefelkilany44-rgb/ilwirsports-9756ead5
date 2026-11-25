import { humanizeArticleDraft } from "@/lib/article-style-policy";
import { fetchArticleRuntimeSource } from "@/lib/article-runtime-evidence.server";
import { runArticleRuntimeObservation } from "@/lib/article-runtime-observation.server";
/**
 * ILWIR Article Autopilot — request-bound recurring worker.
 *
 * Activated pipeline: ten distinct qualified first publications per MYT day,
 * separate writing/review/hero allowances, one paid stage per leased tick.
 * The legacy path remains bounded until the new policy is activated.
 * Session articles have their existing automatic authoring + IndexNow pipeline.
 *
 * This service publishes source-verified, agent-owned drafts. It must never adopt or rewrite a legacy/owner-written product draft merely because the editor did not set a lock; only agent-owned blocked drafts are eligible for bounded repair.
 * A failed gate leaves an auditable draft with reasons. Publishing a public
 * page does NOT assert that Google indexed it.
 */
import {
  readArticleSourceBinding,
  matchesArticleSourceBinding,
  type ArticleSourceBinding,
} from "@/lib/article-source-binding.server";
import { recordArticleSkills, reviewNextArticleSkill } from "@/lib/article-skill-runner.server";
import { verifyNextArticlePublication } from "@/lib/article-public-evidence.server";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { buildReadinessReport } from "@/lib/admin-articles.functions";
import {
  maybeAutoDraftProductArticle,
  repairExistingProductArticle,
} from "@/lib/product-article.functions";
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
import {
  readSearchSignals,
  priorityForProduct,
  submitArticleSitemap,
} from "@/lib/article-autopilot-gsc.server";
import { selectEditorialTopics } from "@/lib/article-editorial-opportunities";
import {
  maintainArticleHeroAssets,
  type HeroMaintenanceResult,
} from "@/lib/article-hero-autopilot.server";
import {
  malaysiaDate,
  claimDailyArticleSlot,
  startArticleProviderAttempt,
  finishArticlePipelineAttempt,
  articleProviderUsage,
  type ArticleProviderUsage,
} from "@/lib/article-agent-budget.server";
import { articleStageFits, type ArticlePipelineWork } from "@/lib/article-pipeline-policy";
import {
  publishReviewedEditorialDrafts,
  recoverEditorialReviewQueue,
} from "@/lib/article-editorial-review.server";
import { rememberArticleDecision, topicKey } from "@/lib/article-agent-memory.server";
import { runWeeklyArticleReport, type AgentWeeklyResult } from "@/lib/article-agent-weekly.server";
import { sha256Hex } from "@/lib/sha256";
import {
  runEditorialPublishingTick,
  type EditorialPublishingResult,
} from "@/lib/article-editorial-autopilot.server";
import { eligibleUnwrittenProductId } from "@/lib/article-product-priority.server";

type Result = {
  checked: number;
  published: string[];
  blocked: string[];
  generated: string[];
  budget: string;
  search: string;
  sitemap: string;
  hero: HeroMaintenanceResult | null;
  weekly: AgentWeeklyResult | null;
  editorial?: EditorialPublishingResult;
  productEvents?: unknown;
  workflows?: unknown;
  backfill?: unknown;
  publicEvidence?: unknown;
  skillReview?: unknown;
  memory: { stored: number; unavailable: number };
};
type Database = typeof supabaseAdmin;

async function refreshProductDraft(
  db: Database,
  article: AutoArticle & {
    id: string;
    updated_at?: string | null;
    seo_title?: string | null;
    meta_description?: string | null;
    excerpt?: string | null;
  },
  dryRun: boolean,
  canonicalEvents = false,
  skillReviewEnabled = false,
  work?: ArticlePipelineWork,
): Promise<{ published: string | null; reason: string | null }> {
  if (!article.product_id) return { published: null, reason: "missing_source_product_id" };
  // Even a blocked-reason write must not replace an owner's concurrent metadata.
  const ownership =
    article.metadata && typeof article.metadata === "object" && !Array.isArray(article.metadata)
      ? (article.metadata as Record<string, unknown>)
      : {};
  if (
    ownership.auto !== true ||
    ownership.article_agent !== "product" ||
    ownership.manual_lock === true
  )
    return { published: null, reason: "manual_content_protected" };
  if (!article.updated_at) return { published: null, reason: "article_version_unavailable" };
  const { data: row, error: sourceError } = await db
    .from("products")
    .select(
      "id,title,slug,description,thumb_url,primary_media,status,is_active,archived_at,catalog_visible,updated_at,product_images(url,position)",
    )
    .eq("id", article.product_id)
    .maybeSingle();
  if (sourceError || !row) return { published: null, reason: "source_product_unavailable" };
  const product = row as AutoProduct;
  if (!product.updated_at) return { published: null, reason: "source_version_unavailable" };
  if (canonicalEvents) {
    let binding: ArticleSourceBinding | null;
    try {
      binding = await readArticleSourceBinding(product.id, db);
    } catch {
      return { published: null, reason: "article_source_binding_unavailable" };
    }
    if (!binding) return { published: null, reason: "article_source_not_ready" };
    if (
      ownership.source_binding_required !== true ||
      !matchesArticleSourceBinding(ownership.source_binding, binding)
    ) {
      if (!dryRun && ownership.autopilot_blockers !== "article_bound_source_changed") {
        const { error } = await db
          .from("articles")
          .update({
            metadata: {
              ...ownership,
              autopilot_status: "blocked",
              autopilot_blockers: "article_bound_source_changed",
            },
          })
          .eq("id", article.id)
          .eq("status", "draft")
          .eq("updated_at", article.updated_at);
        if (error) return { published: null, reason: "article_source_blocker_write_failed" };
      }
      return { published: null, reason: "article_bound_source_changed" };
    }
  }

  // Safe deterministic correction of a known unsourced size-chart promise.
  // No fresh AI charges, no manual/locked content edits, no invented sizing
  // dimensions. Save a private pre-edit snapshot before changing this draft.
  const metaForRepair =
    article.metadata && typeof article.metadata === "object" && !Array.isArray(article.metadata)
      ? (article.metadata as Record<string, unknown>)
      : {};
  if (
    !dryRun &&
    metaForRepair.auto === true &&
    metaForRepair.article_agent === "product" &&
    metaForRepair.manual_lock !== true &&
    article.updated_at
  ) {
    const existingFaq = Array.isArray(article.faq)
      ? (article.faq as Array<{ q: string; a: string }>)
      : [];
    const safe = correctUnverifiedSizingPromises(
      article.body_md ?? "",
      existingFaq,
      product.description ?? "",
    );
    if (safe.changed) {
      const { data: backup, error: backupError } = await db
        .from("article_agent_revisions" as never)
        .insert({
          article_id: article.id,
          source_updated_at: article.updated_at,
          revision_reason: "autonomous_fact_repair",
          previous_content: {
            title: article.title,
            slug: article.slug,
            body_md: article.body_md,
            faq: article.faq,
            seo_title: article.seo_title,
            meta_description: article.meta_description,
            metadata: article.metadata,
            updated_at: article.updated_at,
          },
        } as never)
        .select("id")
        .maybeSingle();
      if (backupError || !backup)
        return { published: null, reason: "fact_repair_backup_unavailable" };
      const { data: corrected, error: correctionError } = await db
        .from("articles")
        .update({
          body_md: safe.body,
          faq: safe.faq,
          ...(work?.runtimeEnabled
            ? {
                metadata: {
                  ...metaForRepair,
                  article_style: humanizeArticleDraft(safe.body).receipt,
                },
              }
            : {}),
        })
        .eq("id", article.id)
        .eq("status", "draft")
        .eq("updated_at", article.updated_at)
        .eq("product_id", product.id)
        .select("updated_at")
        .maybeSingle();
      if (correctionError || !corrected) {
        return { published: null, reason: "fact_repair_conflict" };
      }
      article = {
        ...article,
        body_md: safe.body,
        faq: safe.faq,
        ...(work?.runtimeEnabled
          ? {
              metadata: {
                ...metaForRepair,
                article_style: humanizeArticleDraft(safe.body).receipt,
              },
            }
          : {}),
        updated_at: corrected.updated_at,
      };
    }
  }

  if (!article.updated_at) return { published: null, reason: "article_version_unavailable" };

  // Prepare generated metadata and canonical provenance BEFORE review. The
  // publication transition must not change fields protected by its digest.
  if (work?.runtimeEnabled && !dryRun) {
    const m = article.metadata as Record<string, unknown>;
    const source = verifiedProductSource(product);
    const fields = fillEmptyArticleMetadata({
      title: article.title ?? "",
      slug: article.slug ?? null,
      excerpt: article.excerpt ?? null,
      body_md: article.body_md ?? "",
      seo_title: article.seo_title ?? null,
      meta_description: article.meta_description ?? null,
      faq: Array.isArray(article.faq) ? (article.faq as Array<{ q: string; a: string }>) : null,
    });
    if (!source) return { published: null, reason: "invalid_product_source_url" };
    const style = humanizeArticleDraft(article.body_md ?? "");
    const metadata = {
      ...m,
      ...(!hasRecordedSources(m.sources) ? { sources: [source] } : {}),
      ...(!m.article_style && style.body === article.body_md
        ? { article_style: style.receipt }
        : {}),
    };
    if (
      JSON.stringify(metadata) !== JSON.stringify(m) ||
      fields.seo_title !== article.seo_title ||
      fields.meta_description !== article.meta_description
    ) {
      const updated = await db
        .from("articles")
        .update({
          metadata: metadata as never,
          seo_title: fields.seo_title,
          meta_description: fields.meta_description,
        })
        .eq("id", article.id)
        .eq("status", "draft")
        .eq("updated_at", article.updated_at)
        .select("updated_at")
        .maybeSingle();
      if (updated.error || !updated.data)
        return { published: null, reason: "article_runtime_metadata_revision_conflict" };
      article = {
        ...article,
        metadata,
        seo_title: fields.seo_title,
        meta_description: fields.meta_description,
        updated_at: updated.data.updated_at,
      };
    }
  }

  // Metadata repair can replace the article object. Capture the returned
  // revision once so every later review and CAS uses the same validated value.
  const articleVersion = article.updated_at;
  if (!articleVersion) return { published: null, reason: "article_version_unavailable" };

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
      faq: Array.isArray(article.faq) ? (article.faq as Array<{ q: string; a: string }>) : [],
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
    if (
      !dryRun &&
      (article.metadata as Record<string, unknown> | null)?.autopilot_blockers !== reason
    ) {
      const meta =
        article.metadata && typeof article.metadata === "object" && !Array.isArray(article.metadata)
          ? (article.metadata as Record<string, unknown>)
          : {};
      // Blocked items are rechecked on later ticks, not perpetually retried
      // as the oldest article and not silently dropped from the admin ledger.
      const { data: marked, error: markError } = await db
        .from("articles")
        .update({
          metadata: {
            ...meta,
            autopilot_status: "blocked",
            autopilot_blockers: reason,
            autopilot_checked_at: new Date().toISOString(),
          },
        })
        .eq("id", article.id)
        .eq("status", "draft")
        .eq("product_id", product.id)
        .eq("updated_at", articleVersion)
        .select("id")
        .maybeSingle();
      if (markError) return { published: null, reason: "blocker_receipt_write_failed" };
      if (!marked) return { published: null, reason: "changed_during_review" };
    }
    return { published: null, reason };
  }
  if (dryRun) return { published: null, reason: "dry_run_eligible" };
  let skillReceiptId: string | undefined;
  if (skillReviewEnabled) {
    if (!canonicalEvents) return { published: null, reason: "skill_requires_canonical_source" };
    try {
      const current = await readArticleSourceBinding(product.id, db);
      if (!current || !matchesArticleSourceBinding(ownership.source_binding, current))
        return { published: null, reason: "article_bound_source_changed" };
      const receipt = await recordArticleSkills(
        db,
        {
          article,
          product,
          articleVersion,
          sourceFingerprint: current.fingerprint,
        },
        work,
      );
      if (receipt.state !== "passed" || !receipt.id) {
        if (
          work?.runtimeEnabled &&
          ["blocked", "rejected"].includes(receipt.state) &&
          (article.metadata as Record<string, unknown>).autopilot_status !== "blocked"
        ) {
          await db
            .from("articles")
            .update({
              metadata: {
                ...(article.metadata as Record<string, unknown>),
                autopilot_status: "blocked",
                autopilot_blockers: "article_runtime_or_independent_review_blocked",
              } as never,
            })
            .eq("id", article.id)
            .eq("status", "draft")
            .eq("updated_at", articleVersion);
        }
        return { published: null, reason: "article_skill_" + receipt.state };
      }
      skillReceiptId = receipt.id;
    } catch {
      return { published: null, reason: "article_skill_unavailable" };
    }
  }

  const originalMeta =
    article.metadata && typeof article.metadata === "object" && !Array.isArray(article.metadata)
      ? (article.metadata as Record<string, unknown>)
      : {};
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
    faq: Array.isArray(article.faq) ? (article.faq as Array<{ q: string; a: string }>) : null,
  });
  // Compare-and-swap protects against racing editor changes. The agent can
  // auto-fix EMPTY metadata on its OWN content, never rewrite existing prose.
  let update = db
    .from("articles")
    .update({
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
        ...(skillReceiptId
          ? { article_skill_review_required: true, article_skill_receipt_id: skillReceiptId }
          : {}),
        product_source_updated_at: product.updated_at,
      },
    })
    .eq("id", article.id)
    .eq("status", "draft")
    .eq("product_id", product.id);
  update = update.eq("updated_at", articleVersion);
  const { data: saved, error } = await update.select("slug").maybeSingle();
  if (error) return { published: null, reason: "publish_write_failed" };
  return saved
    ? { published: saved.slug, reason: null }
    : { published: null, reason: "changed_during_review" };
}

export async function runAutopilotTick(
  db: Database = supabaseAdmin,
  env: Record<string, string | undefined> = process.env,
  work?: ArticlePipelineWork,
): Promise<Result> {
  const policy = autopilotPolicy(env);
  if (work) {
    // The activated versioned policy is authoritative for both writing lanes;
    // stale legacy per-kind environment limits cannot silently halve capacity.
    policy.maxProductsPerTick = work.policy.maxPublicationsPerTick;
    policy.maxAiGenerationsPerDay = work.policy.generationAttempts;
  }
  const out: Result = {
    checked: 0,
    published: [],
    blocked: [],
    generated: [],
    budget: "not_used",
    search: "not_checked",
    sitemap: "not_requested",
    hero: null,
    weekly: null,
    memory: { stored: 0, unavailable: 0 },
  };
  // Reconcile committed product publication audits into the existing editorial
  // research memory. Receipt means consumption, never article publication.
  // Agent 5 enables only after applying the forward migration.
  const canonicalEvents = env.ILWIR_OMNI_CANONICAL_EVENTS_ENABLED === "1";
  if (!policy.dryRun && canonicalEvents) {
    try {
      const { data, error } = await db.rpc(
        "omni_growth_claim_events" as never,
        { p_limit: 20 } as never,
      );
      if (error || !data || typeof data !== "object") out.productEvents = { state: "unavailable" };
      else {
        const batch = data as {
          state?: string;
          claims?: Array<{ event_id: string; lease_token: string }>;
        };
        const receipts: unknown[] = [];
        for (const claim of (batch.claims ?? []).slice(0, 20)) {
          try {
            const result = await db.rpc(
              "omni_growth_dispatch_event" as never,
              { p_event_id: claim.event_id, p_lease_token: claim.lease_token } as never,
            );
            receipts.push(
              result.error ? { state: "unavailable", event_id: claim.event_id } : result.data,
            );
          } catch {
            receipts.push({ state: "unavailable", event_id: claim.event_id });
          }
        }
        out.productEvents = { state: batch.state, receipts, source: "canonical_audit_v1" };
      }
    } catch {
      out.productEvents = { state: "unavailable" };
    }
  } else if (policy.dryRun || env.ILWIR_AGENT_PRODUCT_EVENT_RECONCILIATION !== "1") {
    out.productEvents = { state: policy.dryRun ? "dry_run" : "disabled" };
  } else {
    try {
      const { data, error } = await db.rpc(
        "reconcile_article_product_events" as never,
        { p_limit: 20 } as never,
      );
      out.productEvents = error ? { state: "unavailable" } : data;
    } catch {
      out.productEvents = { state: "unavailable" };
    }
  }
  const skillReviewEnabled = env.ILWIR_ARTICLE_SKILL_REVIEW_ENABLED === "1";
  if (
    skillReviewEnabled &&
    canonicalEvents &&
    !policy.dryRun &&
    (!work || work.stage === "review")
  ) {
    try {
      out.skillReview = await reviewNextArticleSkill(db, env, globalThis.fetch, work);
      if (
        !work &&
        ((out.skillReview as { state: string }).state === "review_attempted" ||
          (out.skillReview as { state: string }).state === "receipt_unavailable")
      ) {
        out.budget = "deferred_for_skill_review";
        return out;
      }
    } catch {
      out.skillReview = { state: "unavailable" };
      if (!work) {
        out.budget = "deferred_for_skill_review";
        return out;
      }
    }
  }
  let publicProbeAttempted = false;
  if (canonicalEvents && !policy.dryRun && articleStageFits(work, 10000)) {
    try {
      const receipt = await verifyNextArticlePublication(db, env, work);
      out.publicEvidence = receipt;
      publicProbeAttempted = receipt.state !== "idle" && receipt.state !== "unavailable";
    } catch {
      out.publicEvidence = { state: "unavailable" };
      publicProbeAttempted = true;
    }
  }
  // Existing authenticated hosted tick; workflow activation is independently gated.
  if (policy.dryRun || env.ILWIR_OMNI_WORKFLOWS_ENABLED !== "1") {
    out.workflows = { state: policy.dryRun ? "dry_run" : "disabled" };
  } else {
    try {
      const { data, error } = await db.rpc(
        "omni_workflow_tick" as never,
        { p_limit: 20, p_legacy_events: !canonicalEvents } as never,
      );
      out.workflows = error ? { state: "unavailable" } : data;
    } catch {
      out.workflows = { state: "unavailable" };
    }
  }
  // Read the oldest/priority eligible sources directly, independent of the
  // recent catalog window. This plan does not reserve an AI budget slot.
  let backfillIds: string[] | null = null;
  if (env.ILWIR_AGENT_PRODUCT_BACKFILL_ENABLED === "1") {
    try {
      const { data, error } = await db.rpc(
        "omni_article_backfill_candidates" as never,
        { p_limit: 20 } as never,
      );
      if (error || !Array.isArray(data)) out.backfill = { state: "unavailable" };
      else {
        backfillIds = (data as Array<{ product_id: string }>)
          .map((row) => row.product_id)
          .filter((id) => typeof id === "string" && /^[0-9a-f-]{36}$/i.test(id));
        out.backfill = { state: "planned", candidate_ids: backfillIds };
      }
    } catch {
      out.backfill = { state: "unavailable" };
    }
  } else out.backfill = { state: "disabled" };
  // Run the weekly summary even if the article source queue is empty. It
  // only targets confirmed admins, never players, and uses weekly DB receipts
  // plus a stable email-provider idempotency key to prevent duplicate mail.
  try {
    out.weekly = await runWeeklyArticleReport(db, env);
  } catch {
    out.weekly = { status: "failed", weekStart: null, acceptedByProvider: 0, failed: 1 };
  }
  const remember = async (
    kind: "product" | "session" | "review" | "hub" | "research",
    id: string,
    state: "research" | "deferred" | "draft" | "published" | "withdrawn",
    action: string,
    reason: string | null,
    slug?: string,
    keywords?: string[],
  ) => {
    try {
      const key =
        kind === "research" ? `research:gsc_${sha256Hex(id).slice(0, 18)}` : topicKey(kind, id);
      const status = await rememberArticleDecision(
        {
          key,
          kind,
          state,
          sourceIds: kind === "research" ? [] : [id],
          action,
          reason,
          canonicalUrl:
            slug && /^[a-z0-9-]+$/.test(slug) ? `https://ilwirsports.app/blog/${slug}` : null,
          keywords,
          retryHours: state === "deferred" ? 24 : null,
        },
        db,
      );
      out.memory[status === "stored" ? "stored" : "unavailable"]++;
    } catch {
      out.memory.unavailable++;
    }
  };
  // R196: Collect demand once, BEFORE the independent editorial and product
  // lanes. Previously this happened only after the product generation gate;
  // any attempted editorial guide skipped GSC research entirely.
  const searchSignals = await readSearchSignals(env);
  out.search =
    searchSignals.state === "available"
      ? `available:${searchSignals.keywords.length}_queries`
      : searchSignals.reason;
  if (searchSignals.state === "available") {
    for (const row of selectEditorialTopics(searchSignals.keywords, 3)) {
      await remember(
        "research",
        row.query,
        "research",
        "gsc_topic_observed",
        `intent:${row.intent};sport:${row.sport};next:${row.nextAction};impressions:${row.impressions};clicks:${row.clicks};position:${row.position.toFixed(1)}`,
        undefined,
        [row.query],
      );
    }
  }
  if (work?.runtimeEnabled && work.stage === "maintenance") {
    await runArticleRuntimeObservation(db, env, work, searchSignals);
  }
  // Repair missing hero assets first, independently of the article-writing AI
  // budget. Gallery reuse is free; new illustrative images have a separate
  // durable one-per-day spending claim. Failures remain observable and do not
  // disable the rest of the autonomous publisher.
  try {
    if ((!publicProbeAttempted || work) && articleStageFits(work, 2000))
      out.hero = await maintainArticleHeroAssets(db, env, globalThis.fetch, work);
  } catch (error) {
    out.hero = {
      checked: 0,
      restored: [],
      generated: [],
      failed: ["hero_maintenance_unavailable"],
      skipped: [],
      budget: "failed",
    };
    console.error(
      "[article-autopilot] hero maintenance failed",
      error instanceof Error ? error.name : "unknown",
    );
  }
  // R212 product-first lane uses existing authoritative catalog state, NOT
  // raw GSC queries or an extra AI call. A readable manual/legacy product
  // article always prevents re-generation for that source product.
  let urgentProductId: string | null = null;
  if (
    !policy.dryRun &&
    policy.maxProductsPerTick > 0 &&
    policy.maxAiGenerationsPerDay > 0 &&
    !!env.LOVABLE_API_KEY &&
    (!work || (work.stage === "generation" && work.generationKind === "product")) &&
    (work || (out.hero?.budget !== "completed" && out.hero?.budget !== "failed"))
  ) {
    try {
      urgentProductId = await eligibleUnwrittenProductId(
        db,
        policy.maxAiGenerationsPerDay,
        backfillIds,
      );
    } catch {
      urgentProductId = null;
    }
  }
  // Keep separate paid AI calls sequential across scheduled ticks: do not add a
  // long-form guide request to a tick that already spent time generating a hero.
  if ((work && work.stage !== "generation") || !articleStageFits(work, 70000)) {
    out.editorial = {
      state: "deferred_for_stage",
      slug: null,
      readiness: null,
      blockers: [],
      sitemap: "not_requested",
      attempted: false,
    };
  } else if (
    !work &&
    (publicProbeAttempted || out.hero?.budget === "completed" || out.hero?.budget === "failed")
  ) {
    out.editorial = {
      state: "deferred_for_hero",
      slug: null,
      readiness: null,
      blockers: [],
      sitemap: "not_requested",
      attempted: false,
    };
  } else if (urgentProductId) {
    out.editorial = {
      state: "deferred_for_product",
      slug: null,
      readiness: null,
      blockers: [],
      sitemap: "not_requested",
      attempted: false,
    };
  } else {
    try {
      out.editorial = await runEditorialPublishingTick(
        db,
        env,
        globalThis.fetch,
        searchSignals,
        work,
      );
    } catch (error) {
      out.editorial = {
        state: "failed",
        slug: null,
        readiness: null,
        blockers: ["editorial_lane_unavailable"],
        sitemap: "not_requested",
        attempted: false,
      };
      console.error(
        "[article-autopilot] editorial lane unavailable",
        error instanceof Error ? error.name : "unknown",
      );
    }
  }
  // Durable memory of recent actual publications across all editorial
  // kinds. This observes source-backed CMS receipts; it never turns a draft
  // into a public page or treats noindex content as Google-indexed.
  try {
    const { data: observed, error: observationError } = await db
      .from("articles")
      .select("id,slug,metadata,product_id,session_id")
      .eq("status", "published")
      .contains("metadata", { auto: true })
      .order("updated_at", { ascending: false })
      .limit(14);
    if (!observationError) {
      for (const article of observed ?? []) {
        const meta =
          article.metadata &&
          typeof article.metadata === "object" &&
          !Array.isArray(article.metadata)
            ? (article.metadata as Record<string, unknown>)
            : {};
        const kind = article.session_id
          ? "session"
          : article.product_id
            ? "product"
            : meta.article_agent === "review"
              ? "review"
              : "hub";
        const sourceId = (article.session_id || article.product_id || article.id) as string;
        await remember(
          kind,
          sourceId,
          "published",
          "verified_cms_publication_observed",
          meta.indexable === false ? "cms_published_but_noindex" : null,
          article.slug ?? undefined,
        );
      }
    } else out.memory.unavailable++;
  } catch {
    out.memory.unavailable++;
  }

  // A product being archived/unpublished must immediately withdraw its
  // *agent-owned* public sales article at the next cron tick. No manually
  // authored post is touched; lifecycle update has its own CAS status guard.
  const { data: liveAuto, error: liveAutoError } = await db
    .from("articles")
    .select("id,slug,product_id,metadata,updated_at")
    .eq("status", "published")
    .contains("metadata", { auto: true, article_agent: "product" })
    .not("product_id", "is", null)
    .order("updated_at", { ascending: true })
    .limit(80);
  if (liveAutoError) throw new Error("Agent could not verify live linked articles");
  for (const article of liveAuto ?? []) {
    if (!articleStageFits(work, 2000)) {
      out.blocked.push("lifecycle_time_budget_remaining_work");
      break;
    }
    if (!article.product_id) continue;
    const { data: source, error } = await db
      .from("products")
      .select("id,slug,status,is_active,catalog_visible,archived_at,draft_of,early_access_until")
      .eq("id", article.product_id)
      .maybeSingle();
    if (error) throw new Error("Agent product lifecycle check unavailable");
    const stillSellable = Boolean(
      source &&
      source.status === "published" &&
      source.is_active &&
      source.catalog_visible &&
      !source.archived_at &&
      !source.draft_of &&
      (!source.early_access_until || Date.parse(source.early_access_until) <= Date.now()),
    );
    const meta =
      article.metadata && typeof article.metadata === "object" && !Array.isArray(article.metadata)
        ? (article.metadata as Record<string, unknown>)
        : {};
    if (meta.manual_lock === true) continue;
    let staleBound = false;
    if (canonicalEvents && stillSellable && meta.source_binding_required === true) {
      try {
        const current = await readArticleSourceBinding(article.product_id, db);
        staleBound = current !== null && !matchesArticleSourceBinding(meta.source_binding, current);
      } catch {
        out.blocked.push(`${article.slug}:source_binding_unavailable`);
        continue;
      }
    }
    if (stillSellable && !staleBound) {
      // Older successful publications may still carry a stale draft blocker
      // or lack an explicit reference to their LIVE catalog source. Repair
      // only unlocked agent-owned records; never synthesize outside citations.
      const sourceReference = source ? verifiedProductSource(source) : null;
      const needsSource = !!sourceReference && !hasRecordedSources(meta.sources);
      const needsCleanup = typeof meta.autopilot_blockers === "string" || needsSource;
      if (
        !policy.dryRun &&
        meta.manual_lock !== true &&
        meta.autopilot_status === "published" &&
        needsCleanup
      ) {
        const cleanMeta = { ...meta };
        delete cleanMeta.autopilot_blockers;
        if (needsSource && sourceReference) cleanMeta.sources = [sourceReference];
        const { error: cleanupError } = await db
          .from("articles")
          .update({ metadata: cleanMeta as never })
          .eq("id", article.id)
          .eq("status", "published")
          .eq("product_id", article.product_id)
          .eq("updated_at", article.updated_at);
        if (cleanupError) out.blocked.push(`${article.slug}:published_metadata_cleanup_failed`);
      }
      continue;
    }
    if (meta.manual_lock === true) continue;
    if (!article.updated_at) {
      out.blocked.push(`${article.slug}:article_version_unavailable`);
      continue;
    }
    if (policy.dryRun) {
      out.blocked.push(`${article.slug}:source_product_no_longer_sellable_dry_run`);
      continue;
    }
    const { data: withdrawn, error: withdrawnError } = await db
      .from("articles")
      .update({
        status: "draft",
        published_at: null,
        metadata: {
          ...meta,
          indexable: false,
          enriched: false,
          autopilot_status: staleBound ? "blocked" : "withdrawn_source_unavailable",
          ...(staleBound ? { autopilot_blockers: "article_bound_source_changed" } : {}),
          autopilot_checked_at: new Date().toISOString(),
        },
      })
      .eq("id", article.id)
      .eq("status", "published")
      .eq("product_id", article.product_id)
      .eq("updated_at", article.updated_at)
      .select("id")
      .maybeSingle();
    if (withdrawnError) throw new Error("Cannot withdraw orphaned article");
    if (!withdrawn) out.blocked.push(`${article.slug}:withdrawal_conflict`);
    if (withdrawn) {
      out.blocked.push(
        `${article.slug}:${staleBound ? "withdrawn_stale_source_revision" : "withdrawn_source_product_not_sellable"}`,
      );
      await remember(
        "product",
        article.product_id,
        "withdrawn",
        staleBound ? "source_revision_review" : "withdrawn_source_unavailable",
        staleBound ? "article_bound_source_changed" : "source_not_buyable",
      );
      out.sitemap = await submitArticleSitemap(env);
    }
  }

  // Publish previously grounded agent-owned drafts with no further AI cost.
  if (policy.maxProductsPerTick === 0 && !work) {
    out.budget = "disabled_by_limit";
    return out;
  }
  if (work && articleStageFits(work, 3000)) {
    const recovery = await recoverEditorialReviewQueue(db, work);
    if (recovery.unavailable) out.blocked.push("editorial_review_recovery_unavailable");
    const hubs = await publishReviewedEditorialDrafts(db, work);
    out.published.push(...hubs.published);
    out.blocked.push(...hubs.blocked);
  }
  const { data: pending, error: pendingError } = work
    ? await db.rpc(
        "omni_article_pipeline_pending_products" as never,
        {
          p_limit: Math.min(
            policy.maxProductsPerTick,
            Math.max(0, work.policy.maxPublicationsPerTick - out.published.length),
          ),
        } as never,
      )
    : await db
        .from("articles")
        .select(
          "id,status,title,slug,body_md,excerpt,seo_title,meta_description,hero_url,author_name,faq,metadata,product_id,updated_at",
        )
        .eq("status", "draft")
        .contains("metadata", { auto: true, article_agent: "product" })
        .order("updated_at", { ascending: true })
        .limit(policy.maxProductsPerTick);
  if (pendingError) throw new Error("Agent could not inspect pending product articles");
  for (const row of (pending ?? []) as Array<
    AutoArticle & { id: string; updated_at: string; slug: string }
  >) {
    if (!articleStageFits(work, 2000)) break;
    out.checked++;
    const action = await refreshProductDraft(
      db,
      row,
      policy.dryRun,
      canonicalEvents,
      skillReviewEnabled,
      work,
    );
    if (action.published) {
      out.published.push(action.published);
      if (row.product_id)
        await remember(
          "product",
          row.product_id,
          "published",
          "article_auto_published",
          null,
          action.published,
        );
      if (!canonicalEvents) out.sitemap = await submitArticleSitemap(env);
    } else if (action.reason) {
      out.blocked.push(`${row.slug}:${action.reason}`);
      if (row.product_id)
        await remember(
          "product",
          row.product_id,
          "deferred",
          "source_or_readiness_recheck",
          action.reason,
        );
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
  if (work && work.stage !== "generation") {
    out.budget = work.stage + "_stage_completed";
    return out;
  }
  if (!articleStageFits(work, 73000)) {
    out.budget = "generation_deferred_for_tick_time_budget";
    return out;
  }
  if (!work && publicProbeAttempted) {
    out.budget = "product_generation_deferred_for_public_probe";
    return out;
  }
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
  if (!work && (out.hero?.budget === "completed" || out.hero?.budget === "failed")) {
    out.budget = "product_generation_deferred_for_hero";
    return out;
  }
  // Source discovery is free. Do not claim or consume the daily AI budget
  // until an eligible, not-yet-written product actually exists.
  let finish: (
    status: "completed" | "skipped" | "failed",
    detail: string,
  ) => Promise<void> = async () => {};
  try {
    // Scan a bounded source window. Never select or publish private/draft products.
    const { data: products, error: sourceError } = await db
      .from("products")
      .select(
        "id,title,slug,description,status,is_active,archived_at,catalog_visible,thumb_url,primary_media,product_images(url,position)",
      )
      .eq("status", "published")
      .eq("is_active", true)
      .eq("catalog_visible", true)
      .is("archived_at", null)
      .order("updated_at", { ascending: false })
      .limit(40);
    if (sourceError) throw new Error("Product source scan failed");
    // A protected admin MCP planning tool may prioritize a verified public
    // product on the next tick. This affects research order only, never the
    // source, quality, cost or CMS publish gates.
    const { data: plannedSources, error: planError } = await db
      .from("article_agent_memory" as never)
      .select("topic_key")
      .eq("kind", "product")
      .eq("state", "research")
      .in("last_action", ["owner_priority", "product_published"])
      .order("checked_at", { ascending: false })
      .limit(20);
    if (planError) out.memory.unavailable++;
    const priority = new Set(
      ((plannedSources ?? []) as Array<{ topic_key: string }>).map((v) =>
        v.topic_key.startsWith("product:") ? v.topic_key.slice(8) : "",
      ),
    );
    const catalog = new Map(((products ?? []) as AutoProduct[]).map((p) => [p.id, p]));
    if (backfillIds?.length) {
      const missing = backfillIds.filter((id) => !catalog.has(id));
      if (missing.length) {
        const { data: older, error: olderError } = await db
          .from("products")
          .select(
            "id,title,slug,description,status,is_active,archived_at,catalog_visible,thumb_url,primary_media,product_images(url,position)",
          )
          .in("id", missing)
          .eq("status", "published")
          .eq("is_active", true)
          .eq("catalog_visible", true)
          .is("archived_at", null);
        if (olderError) throw new Error("Backfill source read failed");
        for (const p of (older ?? []) as AutoProduct[]) catalog.set(p.id, p);
      }
    }
    let target: AutoProduct | null = null;
    let existingDraftId: string | null = null;
    let targetBinding: ArticleSourceBinding | undefined;
    const candidates = [...catalog.values()].sort(
      (a, b) =>
        (Number(b.id === urgentProductId) - Number(a.id === urgentProductId)) * 2_000_000 +
        (Number(priority.has(b.id)) - Number(priority.has(a.id))) * 1_000_000 +
        priorityForProduct(b.title, searchSignals) -
        priorityForProduct(a.title, searchSignals),
    );
    for (const product of candidates) {
      existingDraftId = null;
      if (!productEvidenceReady(product).publish) continue;
      const existing = await db
        .from("articles")
        .select("id,status,metadata")
        .eq("product_id", product.id)
        .limit(1)
        .maybeSingle();
      if (existing.error) throw new Error("Article deduplication read failed");
      if (existing.data) {
        const m =
          existing.data.metadata &&
          typeof existing.data.metadata === "object" &&
          !Array.isArray(existing.data.metadata)
            ? (existing.data.metadata as Record<string, unknown>)
            : {};
        // Only an already agent-authored, explicitly blocked product draft
        // can be revised, after a version backup. NEVER adopt owner/manual
        // draft content just because a manual_lock field was absent.
        const needsSourceRewrite =
          existing.data.status === "draft" &&
          m.auto === true &&
          m.article_agent === "product" &&
          m.manual_lock !== true &&
          Number(m.agent_revision_count ?? 0) < 3 &&
          m.autopilot_status === "blocked";
        if (!needsSourceRewrite) continue;
        existingDraftId = existing.data.id;
      } else if (backfillIds && !backfillIds.includes(product.id)) continue;
      if (canonicalEvents) {
        let binding: ArticleSourceBinding | null;
        try {
          binding = await readArticleSourceBinding(product.id, db);
        } catch {
          out.blocked.push(`${product.slug}:source_binding_unavailable`);
          continue;
        }
        if (!binding) {
          existingDraftId = null;
          continue;
        }
        targetBinding = binding;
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
    if (work?.runtimeEnabled && articleStageFits(work, 78_000)) {
      const read = await db.rpc(
        "omni_article_runtime_link_candidates" as never,
        { p_product: target.id } as never,
      );
      const candidates =
        !read.error && Array.isArray(read.data)
          ? (read.data as Array<{ url: string; title: string }>)
          : [];
      const allowed = new Set(candidates.map((c) => c.url));
      const sources = await Promise.allSettled(
        candidates
          .slice(0, 2)
          .map((c) =>
            fetchArticleRuntimeSource(
              c.url,
              allowed,
              "internal_route",
              "Related public ILWIR article; catalog remains sole authority for this product's price, material, dimensions and availability.",
            ),
          ),
      );
      work.researchSources = sources.flatMap((s) => (s.status === "fulfilled" ? [s.value] : []));
    }
    if (!articleStageFits(work, 73_000)) {
      out.budget = "generation_deferred_for_research_time_budget";
      return out;
    }
    // The per-day multi-slot UNIQUE claim is the concurrency and spending
    // boundary, not an agent prompt. Each provider attempt consumes a slot,
    // and there are no claims during empty candidate discovery.
    const claim = work
      ? await claimDailyArticleSlot(db, "product", malaysiaDate(), policy.maxAiGenerationsPerDay, {
          work,
          stage: existingDraftId ? "revision" : "generation",
        })
      : await claimDailyArticleSlot(db, "product", malaysiaDate(), policy.maxAiGenerationsPerDay);
    if (!claim) {
      out.budget = "daily_generation_limit_reached";
      return out;
    }
    const leaseId = claim.id;
    let generatedArticleId: string | null = null;
    let providerUsage: ArticleProviderUsage | null = null;
    finish = async (status, detail) => {
      if (work)
        return finishArticlePipelineAttempt(
          db,
          work,
          leaseId,
          status,
          detail,
          generatedArticleId,
          providerUsage,
        );
      const { error: receiptError } = await db
        .from("article_agent_runs" as never)
        .update({
          status,
          detail: detail.slice(0, 400),
          finished_at: new Date().toISOString(),
        } as never)
        .eq("id", leaseId);
      if (receiptError) throw new Error("Article generation receipt unavailable");
    };
    const terms =
      searchSignals.state === "available"
        ? searchSignals.keywords
            .filter(
              (k) => priorityForProduct(target!.title, { ...searchSignals, keywords: [k] }) > 0,
            )
            .slice(0, 5)
            .map((k) => k.query)
        : [];
    const generationOptions = {
      fromAutopilot: true as const,
      sourceBinding: targetBinding,
      searchTerms: terms,
      runtimeSources: work?.researchSources,
      beforeProvider: work ? () => startArticleProviderAttempt(db, work, leaseId) : undefined,
      onUsage: (usage: unknown) => {
        providerUsage = articleProviderUsage(usage);
      },
    };
    const draft = existingDraftId
      ? await repairExistingProductArticle(target.id, existingDraftId, generationOptions)
      : await maybeAutoDraftProductArticle(target.id, generationOptions);
    if (!draft.created) {
      out.budget = "generation_skipped";
      out.blocked.push(`${target.slug}:${draft.reason}`);
      if (!existingDraftId)
        await remember("product", target.id, "deferred", "generation_retry_backoff", draft.reason);
      await finish("failed", draft.reason);
      return out;
    }
    out.generated.push(draft.slug);
    const { data: created } = await db
      .from("articles")
      .select(
        "id,status,title,slug,body_md,excerpt,seo_title,meta_description,hero_url,author_name,faq,metadata,product_id,updated_at",
      )
      .eq("product_id", target.id)
      .eq("slug", draft.slug)
      .maybeSingle();
    if (created) {
      generatedArticleId = created.id;
    }
    if (created && (!work || out.published.length < work.policy.maxPublicationsPerTick)) {
      const action = await refreshProductDraft(
        db,
        created,
        policy.dryRun,
        canonicalEvents,
        skillReviewEnabled,
        work,
      );
      out.checked++;
      if (action.published) {
        out.published.push(action.published);
        await remember(
          "product",
          target.id,
          "published",
          "new_article_published",
          null,
          action.published,
        );
        if (!canonicalEvents) out.sitemap = await submitArticleSitemap(env);
      } else if (action.reason) {
        out.blocked.push(`${draft.slug}:${action.reason}`);
        await remember(
          "product",
          target.id,
          "deferred",
          "generated_draft_needs_correction",
          action.reason,
        );
      }
    }
    out.budget = "generation_complete";
    await finish(
      "completed",
      JSON.stringify({ generated: out.generated, published: out.published, blocked: out.blocked }),
    );
  } catch (error) {
    out.budget = "failed";
    await finish("failed", error instanceof Error ? error.message : "unknown_failure");
    throw error;
  }
  return out;
}
