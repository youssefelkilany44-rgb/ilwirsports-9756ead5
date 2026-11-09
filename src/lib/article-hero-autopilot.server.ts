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
): Promise<HeroMaintenanceResult> {
  const report: HeroMaintenanceResult = {
    checked: 0, restored: [], generated: [], failed: [], skipped: [], budget: "not_used",
  };
  const { data, error } = await db.from("articles")
    .select("id,slug,title,status,body_md,product_id,session_id,hero_url,hero_job_status,hero_job_started_at,sport_slug,city,metadata")
    .in("status", ["draft", "scheduled"])
    .is("hero_url", null)
    .order("updated_at", { ascending: true }).limit(40);
  if (error) throw new Error("Article hero scan unavailable");
  const candidates = ((data ?? []) as HeroRow[]).filter((r) => heroAutoEligible(r));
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
        .eq("hero_job_status", row.hero_job_status ?? "idle");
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
  // Claim a day only for real image-generation work. Never spend to discover
  // an empty list. The private table's UNIQUE(day,kind) is the race barrier.
  const { data: lease, error: leaseError } = await db.from("article_agent_runs" as never)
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
  let claimed = false;
  const finishLedger = async (status: "completed" | "failed" | "skipped", detail: string) => {
    const { error: updateError } = await db.from("article_agent_runs" as never).update({
      status, detail: detail.slice(0, 400), finished_at: new Date().toISOString(),
    } as never).eq("id", leaseId);
    if (updateError) throw new Error("Hero spending receipt could not be written");
  };
  try {
    const { data: claimedRow, error: claimError } = await db.from("articles").update({
      hero_job_status: "processing", hero_job_started_at: startedAt, hero_job_error: null,
      metadata: { ...targetMeta, hero_auto_attempts: attempt, hero_auto_checked_at: startedAt },
    }).eq("id", target.id).is("hero_url", null)
      .eq("hero_job_status", target.hero_job_status ?? "idle")
      .in("status", ["draft", "scheduled"]).select("id").maybeSingle();
    if (claimError) throw new Error("Hero image lease could not be claimed");
    if (!claimedRow) {
      report.budget = "article_changed_before_hero_claim";
      await finishLedger("skipped", report.budget);
      return report;
    }
    claimed = true;
    const prompt = `Original editorial sports illustration for ILWIR SPORTS: ${target.title}. ${target.sport_slug ?? "Community sports"} in ${target.city ?? "Malaysia"}. Premium cinematic outdoor/indoor sports ambience, horizontal composition, realistic diversity of participants, modest sports clothing, no logos, no typography, no recognizable real people, no claims about an actual match or venue. Illustrative artwork, not documentary photography.`;
    const result = await runArticleHeroJob(prompt, "low", {
      apiKey: env.LOVABLE_API_KEY,
      fetch: providerFetch,
      isCurrent: async () => {
        const { data: active, error: checkError } = await db.from("articles").select("id")
          .eq("id", target.id).eq("hero_job_started_at", startedAt)
          .eq("hero_job_status", "processing").is("hero_url", null).maybeSingle();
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
          .eq("hero_job_status", "processing")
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
    if (claimed) {
      await db.from("articles").update({
        hero_job_status: "failed",
        hero_job_error: "Automatic image generation encountered an error. Review provider and worker logs.",
      }).eq("id", target.id).eq("hero_job_started_at", startedAt)
        .eq("hero_job_status", "processing");
    }
    await finishLedger("failed", error instanceof Error ? error.message : "hero_job_failure");
  }
  return report;
}
