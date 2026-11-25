/**
 * Spec 036 - autonomous article hero maintenance.
 *
 * Runs inside the existing authenticated hourly article cron. Never starts
 * browser work or trusts an article's claims. For product articles the real
 * source gallery is preferred over a fabricated AI rendering at zero AI cost.
 * For long non-product editorial drafts, at most one AI illustration per MY
 * date is allowed through the private durable spending ledger.
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { verifiedProductHero, type AutoProduct } from "@/lib/article-autopilot-policy";
import { runArticleHeroJob } from "@/lib/article-hero-job.server";
import { claimDailyArticleSlot, startArticleProviderAttempt, finishArticlePipelineAttempt } from "@/lib/article-agent-budget.server";
import { articleStageFits, type ArticlePipelineWork } from "@/lib/article-pipeline-policy";

type Db = typeof supabaseAdmin;
type HeroRow = {
  id: string;
  slug: string | null;
  title: string | null;
  status: string;
  body_md: string | null;
  product_id: string | null;
  session_id: string | null;
  hero_url: string | null;
  hero_job_status: string | null;
  hero_job_started_at: string | null;
  sport_slug: string | null;
  city: string | null;
  metadata: unknown;
  updated_at: string | null;
};
export type HeroMaintenanceResult = {
  checked: number;
  restored: string[];
  generated: string[];
  failed: string[];
  skipped: string[];
  budget: string;
};
function meta(row: HeroRow): Record<string, unknown> {
  return row.metadata && typeof row.metadata === "object" && !Array.isArray(row.metadata)
    ? row.metadata as Record<string, unknown> : {};
}
// The provider request is fenced by job start time; expiry is a failed
// attempt, never proof of delivery. Keep the lease window conservative.
export const HERO_LEASE_MS = 15 * 60_000;
export function staleHeroProcessing(status: string | null, startedAt: string | null, now = Date.now()): boolean {
  if (status !== "processing") return false;
  const started = Date.parse(startedAt ?? "");
  return !Number.isFinite(started) || now - started >= HERO_LEASE_MS;
}
export function heroAutoEligible(row: HeroRow, now = Date.now()): boolean {
  if (!row.id || !row.slug || !row.title || row.hero_url) return false;
  if (!["draft", "scheduled"].includes(row.status)) return false;
  const m = meta(row);
  if (m.session_article === true || m.qa === true || m.manual_hero_lock === true) return false;
  if (/\b(?:qa probe|test fixture|lifecycle probe)\b/i.test(row.title)) return false;
  if ((row.body_md ?? "").split(/\s+/).filter(Boolean).length < 200) return false;
  if (Number(m.hero_auto_attempts ?? 0) >= 3) return false;
  if (row.hero_job_status === "processing") return false;
  // A real source photograph may safely repair a recently failed AI job
  // immediately. Backoff applies only to expensive AI provider retries.
  return true;
}
function malaysiaDay() {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kuala_Lumpur", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date());
  const val = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${val("year")}-${val("month")}-${val("day")}`;
}
export async function maintainArticleHeroAssets(
  db: Db = supabaseAdmin,
  env: Record<string, string | undefined> = process.env,
  providerFetch: typeof fetch = globalThis.fetch,
  work?: ArticlePipelineWork,
): Promise<HeroMaintenanceResult> {
  const report: HeroMaintenanceResult = {
    checked: 0, restored: [], generated: [], failed: [], skipped: [], budget: "not_used",
  };
  // Recover stale leases separately so a large set of blocked draft rows
  // cannot indefinitely hide expired processing jobs. Never touch body text.
  const now = Date.now();
  const cutoff = new Date(now - HERO_LEASE_MS).toISOString();
  const stale = await db.from("articles")
    .select("id,slug,hero_job_status,hero_job_started_at,updated_at")
    .in("status", ["draft", "scheduled"]).is("hero_url", null)
    .eq("hero_job_status", "processing")
    .or(`hero_job_started_at.lt.${cutoff},hero_job_started_at.is.null`)
    .order("hero_job_started_at", { ascending: true, nullsFirst: true }).limit(20);
  if (stale.error) throw new Error("Expired hero lease scan unavailable");
  for (const row of stale.data ?? []) {
    if (!staleHeroProcessing(row.hero_job_status, row.hero_job_started_at, now) || !row.updated_at) continue;
    if (env.ILWIR_AGENT_DRY_RUN === "1") {
      report.skipped.push(`${row.slug}:expired_hero_lease_dry_run`);
      continue;
    }
    const expired = await db.from("articles").update({
      hero_job_status: "failed",
      hero_job_error: "Hero lease expired before a completion receipt was recorded. Automatic retry remains budget limited.",
      // Record the recovery time so the existing cooldown also handles
      // legacy processing rows whose original start time was null.
      hero_job_started_at: new Date(now).toISOString(),
    }).eq("id", row.id).eq("updated_at", row.updated_at)
      .eq("hero_job_status", "processing").is("hero_url", null)
      .in("status", ["draft", "scheduled"]).select("id").maybeSingle();
    if (expired.error) throw new Error("Expired hero lease recovery unavailable");
    if (expired.data) report.failed.push(`${row.slug}:expired_hero_lease`);
    else report.skipped.push(`${row.slug}:lease_changed_before_recovery`);
  }
  const { data, error } = await db.from("articles")
    .select("id,slug,title,status,body_md,product_id,session_id,hero_url,hero_job_status,hero_job_started_at,sport_slug,city,metadata,updated_at")
    .in("status", ["draft", "scheduled"])
    .is("hero_url", null)
    .order("updated_at", { ascending: true }).limit(40);
  if (error) throw new Error("Article hero scan unavailable");
  const candidates = ((data ?? []) as HeroRow[]).filter((r) => heroAutoEligible(r) && r.updated_at);
  let illustration: HeroRow | null = null;
  for (const row of candidates) {
    report.checked++;
    if (row.product_id) {
      const { data: product, error: productError } = await db.from("products")
        .select("id,title,slug,description,status,is_active,archived_at,catalog_visible,thumb_url,primary_media,product_images(url,position)")
        .eq("id", row.product_id).maybeSingle();
      if (productError || !product) {
        report.skipped.push(`${row.slug}:product_source_unavailable`);
        continue;
      }
      const source = product as AutoProduct;
      if (source.status !== "published" || !source.is_active || !source.catalog_visible || source.archived_at) {
        report.skipped.push(`${row.slug}:product_not_public`);
        continue;
      }
      const image = verifiedProductHero(source);
      if (!image) {
        // Never fabricate a photo of a real garment or product when the catalog
        // lacks its actual photo. Wait for a verified product gallery.
        report.skipped.push(`${row.slug}:catalog_image_missing`);
        continue;
      }
      if (env.ILWIR_AGENT_DRY_RUN === "1") {
        report.skipped.push(`${row.slug}:catalog_photo_eligible_dry_run`);
        continue;
      }
      const m = meta(row);
      let update = db.from("articles").update({
        hero_url: image,
        hero_job_status: "completed",
        hero_job_error: null,
        hero_job_started_at: new Date().toISOString(),
        metadata: { ...m, hero_source: "verified_product_gallery", hero_auto_checked_at: new Date().toISOString() },
      }).eq("id", row.id).in("status", ["draft", "scheduled"]).is("hero_url", null)
        .eq("updated_at", row.updated_at!);
      update = row.hero_job_status === null ? update.is("hero_job_status", null) : update.eq("hero_job_status", row.hero_job_status);
      const { data: saved, error: savedError } = await update.select("id").maybeSingle();
      if (savedError) throw new Error("Could not attach verified product hero");
      if (saved) report.restored.push(row.slug!);
      else report.skipped.push(`${row.slug}:changed_during_image_selection`);
      continue;
    }
    const cooldownComplete = row.hero_job_status !== "failed" || !row.hero_job_started_at
      || Date.parse(row.hero_job_started_at) <= Date.now() - 60 * 60_000;
    if (!row.session_id && cooldownComplete && !illustration) illustration = row;
  }
  if (!illustration) {
    report.budget = "no_ai_illustration_candidate";
    return report;
  }
  if (env.ILWIR_AGENT_DRY_RUN === "1") {
    report.budget = "dry_run";
    return report;
  }
  if (!env.LOVABLE_API_KEY) {
    report.budget = "ai_gateway_not_configured";
    return report;
  }
  if (work && (work.stage !== "hero" || !articleStageFits(work, 75_000))) {
    report.budget = "generation_deferred_for_stage";
    return report;
  }
  // Claim a day only for real image-generation work. Never spend to discover
  // an empty list. The private table's UNIQUE(day,kind) is the race barrier.
  const { data: lease, error: leaseError } = work
    ? { data: await claimDailyArticleSlot(db, "hero", malaysiaDay(), work.policy.heroAttempts, { work, stage: "hero" }), error: null }
    : await db.from("article_agent_runs" as never)
      .insert({ run_day: malaysiaDay(), kind: "hero", status: "claimed" } as never)
      .select("id").maybeSingle();
  if (leaseError?.code === "23505" || (!lease && !leaseError)) {
    report.budget = "daily_image_budget_claimed";
    return report;
  }
  if (leaseError || !lease) throw new Error("Hero spending ledger unavailable");
  const leaseId = (lease as { id: string }).id;
  const target = illustration;
  const startedAt = new Date().toISOString();
  const targetMeta = meta(target);
  const attempt = Number(targetMeta.hero_auto_attempts ?? 0) + 1;
  let claimedVersion: string | null = null;
  const finishLedger = async (status: "completed" | "failed" | "skipped", detail: string) => {
    if (work) return finishArticlePipelineAttempt(db, work, leaseId, status, detail, target.id);
    const { error: updateError } = await db.from("article_agent_runs" as never).update({
      status, detail: detail.slice(0, 400), finished_at: new Date().toISOString(),
    } as never).eq("id", leaseId);
    if (updateError) throw new Error("Hero spending receipt could not be written");
  };
  try {
    let claim = db.from("articles").update({
      hero_job_status: "processing", hero_job_started_at: startedAt, hero_job_error: null,
      metadata: { ...targetMeta, hero_auto_attempts: attempt, hero_auto_checked_at: startedAt },
    }).eq("id", target.id).is("hero_url", null)
      .eq("updated_at", target.updated_at!)
      .in("status", ["draft", "scheduled"]);
    claim = target.hero_job_status === null ? claim.is("hero_job_status", null) : claim.eq("hero_job_status", target.hero_job_status);
    const { data: claimedRow, error: claimError } = await claim.select("id,updated_at").maybeSingle();
    if (claimError) throw new Error("Hero image lease could not be claimed");
    if (!claimedRow?.updated_at) {
      report.budget = "article_changed_before_hero_claim";
      await finishLedger("skipped", report.budget);
      return report;
    }
    claimedVersion = claimedRow.updated_at;
    if (work) await startArticleProviderAttempt(db, work, leaseId);
    const prompt = `Original editorial sports illustration for ILWIR SPORTS: ${target.title}. ${target.sport_slug ?? "Community sports"} in ${target.city ?? "Malaysia"}. Premium cinematic outdoor/indoor sports ambience, horizontal composition, realistic diversity of participants, modest sports clothing including compression bottoms fully covering the knees, no logos, no typography, no recognizable real people, no claims about an actual match or venue. Illustrative artwork, not documentary photography.`;
    const result = await runArticleHeroJob(prompt, "low", {
      apiKey: env.LOVABLE_API_KEY,
      fetch: providerFetch,
      isCurrent: async () => {
        const { data: active, error: checkError } = await db.from("articles").select("id")
          .eq("id", target.id).eq("hero_job_started_at", startedAt)
          .eq("updated_at", claimedRow.updated_at).eq("hero_job_status", "processing").is("hero_url", null).maybeSingle();
        if (checkError) throw new Error("Hero lease validation failed");
        return Boolean(active);
      },
      upload: async (bytes) => {
        const path = `article-hero/${target.slug}-${crypto.randomUUID()}.png`;
        const stored = await db.storage.from("branding").upload(path, bytes, {
          contentType: "image/png", upsert: false,
        });
        if (stored.error || !stored.data?.path) throw new Error("Hero image storage failed");
        return db.storage.from("branding").getPublicUrl(stored.data.path).data.publicUrl;
      },
      finish: async (status, reason, url) => {
        const { data: saved, error: savedError } = await db.from("articles").update({
          hero_job_status: status,
          hero_job_error: reason,
          ...(url ? { hero_url: url } : {}),
        }).eq("id", target.id).eq("hero_job_started_at", startedAt)
          .eq("updated_at", claimedRow.updated_at).eq("hero_job_status", "processing").is("hero_url", null)
          .in("status", ["draft", "scheduled"]).select("id").maybeSingle();
        if (savedError) throw new Error("Hero job completion could not be saved");
        return Boolean(saved);
      },
    });
    if (result === "completed") report.generated.push(target.slug!);
    if (result === "failed") report.failed.push(`${target.slug}:provider_or_storage_error`);
    if (result === "superseded") report.skipped.push(`${target.slug}:lease_superseded`);
    report.budget = result;
    await finishLedger(result === "completed" ? "completed" : result === "failed" ? "failed" : "skipped", report.budget);
  } catch (error) {
    report.failed.push(`${target.slug}:hero_worker_failure`);
    report.budget = "failed";
    if (claimedVersion) {
      await db.from("articles").update({
        hero_job_status: "failed",
        hero_job_error: "Automatic image generation encountered an error. Review provider and worker logs.",
      }).eq("id", target.id).eq("hero_job_started_at", startedAt)
        .eq("updated_at", claimedVersion).eq("hero_job_status", "processing").is("hero_url", null).in("status", ["draft", "scheduled"]);
    }
    await finishLedger("failed", error instanceof Error ? error.message : "hero_job_failure");
  }
  return report;
}
