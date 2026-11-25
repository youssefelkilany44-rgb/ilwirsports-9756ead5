/**
 * Spec 019 FR-019-04/06/07/09 / T204 + T206 — publish side effects.
 *
 * Called by `publishProduct` / `unpublishProduct` AFTER the atomic RPC has
 * succeeded. Every step is best-effort: a failure is logged and audited and is
 * NEVER rethrown, because a broken article must not roll back a live product.
 *
 * Steps use idempotency guards; launch delivery is at-most-once and reports
 * no-retry outcomes after its durable claim:
 *   - SEO fills only empty, unlocked fields.
 *   - Product publication queues source-backed editorial research; it never
 *     directly publishes a templated article or overwrites a linked draft.
 *   - The launch announcement is guarded by `products.metadata.launched_at` and
 *     carries dedupeKey `store_launch:<id>`, so it can fire at most once.
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { fillProductSeo, type ProductSeoProduct } from "@/lib/store/product-seo";
import { rememberArticleDecision, topicKey } from "@/lib/article-agent-memory.server";

const AUDIT_ENTITY = "products";

type EffectsContext = { userId?: string | null };

async function audit(
  action: string,
  productId: string,
  actor: string | null,
  after: Record<string, unknown>,
): Promise<boolean> {
  try {
    const { error } = await supabaseAdmin
      .from("store_audit_log")
      .insert({ actor, action, entity: AUDIT_ENTITY, entity_id: productId, after: after as never });
    return !error;
  } catch {
    // Auditing must never break the caller.
    return false;
  }
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? { ...(value as Record<string, unknown>) }
    : {};
}

/** Read the columns the generators need. Returns null when the row is gone. */
async function readProductForEffects(productId: string): Promise<Record<string, unknown> | null> {
  const { data, error } = await supabaseAdmin
    .from("products")
    .select(
      "id, slug, title, description, product_kind, billing_model, price_cents, compare_at_price_cents, currency, external_url, delivery_method, fulfillment_type, download_limit, inventory_policy, metadata, faq, pillars, status, is_active, catalog_visible, archived_at",
    )
    .eq("id", productId)
    .maybeSingle();
  if (error || !data) return null;
  return data as unknown as Record<string, unknown>;
}

/** Step (a): fill empty, unlocked SEO fields into `products.metadata`. */
async function applySeo(product: Record<string, unknown>): Promise<string[]> {
  const productId = String(product.id);
  const fill = fillProductSeo(product as unknown as ProductSeoProduct);
  if (!fill.filled.length) return [];

  const { data, error } = await supabaseAdmin.rpc("apply_product_seo_patch", {
    p_product_id: productId,
    p_metadata_patch: fill.metadata as never,
    p_faq: (fill.faq ?? null) as never,
    p_pillars: (fill.pillars ?? null) as never,
  });
  if (error) throw new Error(error.message);
  const result = data as { ok?: boolean; applied?: unknown } | null;
  if (!result?.ok) throw new Error("product_seo_patch_not_applied");
  const applied = Array.isArray(result.applied)
    ? result.applied.filter((field): field is string => typeof field === "string")
    : [];

  if (applied.length > 0) await audit("store.seo_filled", productId, null, { fields: applied });
  return applied;
}

/** Step (b): safely queue a product source for the existing Article Brain.
 * A templated article must NEVER become public merely because a catalog
 * product was published: the autonomous publisher owns source verification,
 * author locks, quality scoring, deduplication and the paid AI lease.
 * This is a durable, free planning signal, not a new AI request or publisher.
 */
async function queueProductArticle(
  product: Record<string, unknown>,
): Promise<"queued" | "existing_article_preserved" | "planning_unavailable" | "not_public"> {
  const productId = String(product.id);
  if (product.status !== "published" || product.is_active !== true ||
      product.catalog_visible !== true || product.archived_at) return "not_public";
  const { data: existing, error: readError } = await supabaseAdmin
    .from("articles")
    .select("id,status,metadata")
    .eq("product_id", productId)
    .limit(1)
    .maybeSingle();
  if (readError) throw new Error(readError.message);
  // Preserve ALL linked articles, including manual and locked drafts. An
  // already published agent-owned page will be maintained by the cron lane.
  if (existing) return "existing_article_preserved";

  const memory = await rememberArticleDecision({
    key: topicKey("product", productId),
    kind: "product",
    state: "research",
    sourceIds: [productId],
    action: "product_published",
    reason: "New public product awaiting source-backed Article Brain review",
  });
  if (memory !== "stored") return "planning_unavailable";
  await audit("store.article_research_queued", productId, null, {
    scheduler: "hourly_article_autopilot", paid_generation: false,
  });
  return "queued";
}

type LaunchAnnouncementOutcome = {
  status:
    | "already_attempted"
    | "already_claimed"
    | "claim_unknown"
    | "audience_read_failed"
    | "no_opted_in_members"
    | "preference_read_failed"
    | "no_eligible_recipients"
    | "already_processed"
    | "no_push_tokens"
    | "push_failed"
    | "partial_push_failure"
    | "dispatch_outcome_unknown"
    | "sent_to_fcm";
  audience_count: number | null;
  attempted: number | null;
  tokens: number | null;
  pushed: number | null;
  push_failed: number | null;
  emailed: number | null;
  email_fallback_suppressed: boolean;
  retry_suppressed: true;
  audit_recorded: boolean;
};

type NotifyDispatchSummary = {
  attempted?: number;
  history?: number;
  tokens?: number;
  pushed?: number;
  emailed?: number;
  skipped?: number;
  failed?: number;
  steps?: Array<{ step?: string; ok?: boolean }>;
};

function validCount(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

/** Step (c): make one at-most-once store-launch push attempt (T206). */
async function queueLaunchAnnouncement(
  product: Record<string, unknown>,
): Promise<LaunchAnnouncementOutcome> {
  const productId = String(product.id);
  const meta = asRecord(product.metadata);
  const emptyOutcome = (
    status: LaunchAnnouncementOutcome["status"],
    extra: Partial<LaunchAnnouncementOutcome> = {},
  ): LaunchAnnouncementOutcome => ({
    status,
    audience_count: null,
    attempted: null,
    tokens: null,
    pushed: null,
    push_failed: null,
    emailed: null,
    email_fallback_suppressed: true,
    retry_suppressed: true,
    audit_recorded: false,
    ...extra,
  });
  if (typeof meta.launched_at === "string" && meta.launched_at) {
    const auditRecorded = await audit("store.launch_delivery_result", productId, null, {
      status: "already_attempted",
      retry_suppressed: true,
    });
    return emptyOutcome("already_attempted", { audit_recorded: auditRecorded });
  }

  // Claim the first-publish slot through an atomic JSONB field update. It merges
  // launched_at into the latest row value and cannot replace concurrent owner
  // metadata edits. A lost response is fail-closed; this invocation does not send.
  let claim: { claimed?: boolean; reason?: string; launched_at?: string } | null = null;
  try {
    const { data, error } = await supabaseAdmin.rpc("claim_product_launch_announcement", {
      p_product_id: productId,
    });
    if (error) {
      const auditRecorded = await audit("store.launch_delivery_result", productId, null, {
        status: "claim_unknown",
        retry_suppressed: true,
      });
      return emptyOutcome("claim_unknown", { audit_recorded: auditRecorded });
    }
    claim = data as { claimed?: boolean; reason?: string; launched_at?: string } | null;
  } catch {
    const auditRecorded = await audit("store.launch_delivery_result", productId, null, {
      status: "claim_unknown",
      retry_suppressed: true,
    });
    return emptyOutcome("claim_unknown", { audit_recorded: auditRecorded });
  }
  if (claim?.claimed !== true) {
    const status = claim?.reason === "product_not_found" ? "claim_unknown" : "already_claimed";
    const auditRecorded = await audit("store.launch_delivery_result", productId, null, {
      status,
      retry_suppressed: true,
    });
    return emptyOutcome(status, { audit_recorded: auditRecorded });
  }

  // Opted-in members only. notifyUsers rechecks explicit promo consent,
  // reserves the shared recipient cap, and applies this launch's dedupe key.
  // Quiet-hour recipients are skipped without deferral. The generic email
  // fallback lacks marketing consent, so suppress it until a compliant
  // marketing dispatcher is available.
  let audience: Array<{ id: string }> = [];
  try {
    const { data, error: audError } = await supabaseAdmin
      .from("profiles_private")
      .select("id")
      .eq("notif_promos", true)
      .eq("notif_drops", true)
      .limit(5000);
    if (audError) {
      const auditRecorded = await audit("store.launch_delivery_result", productId, null, {
        status: "audience_read_failed",
        retry_suppressed: true,
      });
      return emptyOutcome("audience_read_failed", { audit_recorded: auditRecorded });
    }
    audience = (data ?? []) as Array<{ id: string }>;
  } catch {
    const auditRecorded = await audit("store.launch_delivery_result", productId, null, {
      status: "audience_read_failed",
      retry_suppressed: true,
    });
    return emptyOutcome("audience_read_failed", { audit_recorded: auditRecorded });
  }
  const userIds = audience.map((r) => r.id);
  if (!userIds.length) {
    const auditRecorded = await audit("store.launch_delivery_result", productId, null, {
      status: "no_opted_in_members",
      audience_count: 0,
      retry_suppressed: true,
    });
    return emptyOutcome("no_opted_in_members", {
      audience_count: 0,
      audit_recorded: auditRecorded,
    });
  }

  const productUrl = `/product/${String(product.slug)}`;

  let delivery: NotifyDispatchSummary;
  try {
    const { notifyUsers } = await import("@/lib/notify.server");
    delivery = (await notifyUsers({
      userIds,
      category: "promos",
      title: `New in the ILWIR store: ${String(product.title)}`,
      body: "Fresh on ILWIR Sports — take a look.",
      url: productUrl,
      source: "store.launch",
      dedupeKey: `store_launch:${productId}`,
      event: "store_launch",
      suppressEmailFallback: true,
    })) as NotifyDispatchSummary;
  } catch {
    const auditRecorded = await audit("store.launch_delivery_result", productId, null, {
      status: "dispatch_outcome_unknown",
      audience_count: userIds.length,
      retry_suppressed: true,
    });
    return emptyOutcome("dispatch_outcome_unknown", {
      audience_count: userIds.length,
      audit_recorded: auditRecorded,
    });
  }

  const attempted = validCount(delivery?.attempted) ? delivery.attempted : null;
  const history = validCount(delivery?.history) ? delivery.history : null;
  const tokens = validCount(delivery?.tokens) ? delivery.tokens : null;
  const pushed = validCount(delivery?.pushed) ? delivery.pushed : null;
  const emailed = validCount(delivery?.emailed) ? delivery.emailed : null;
  const skipped = validCount(delivery?.skipped) ? delivery.skipped : null;
  const pushFailed = validCount(delivery?.failed) ? delivery.failed : null;
  const historyCount = history ?? -1;
  const tokenCount = tokens ?? -1;
  const pushedCount = pushed ?? -1;
  const emailedCount = emailed ?? -1;
  const skippedCount = skipped ?? -1;
  const pushFailedCount = pushFailed ?? -1;
  const countsValid = [attempted, history, tokens, pushed, emailed, skipped, pushFailed].every(
    (value) => value !== null,
  );
  const stepFailed = delivery?.steps?.some((step) => step.ok === false) ?? false;
  const preferenceReadFailed =
    delivery?.steps?.some((step) => step.step === "load_prefs" && step.ok === false) ?? false;
  let status: LaunchAnnouncementOutcome["status"];
  if (!countsValid || emailedCount !== 0) status = "dispatch_outcome_unknown";
  else if (preferenceReadFailed) status = "preference_read_failed";
  else if (pushFailedCount > 0 && pushedCount > 0) status = "partial_push_failure";
  else if (pushFailedCount > 0) status = "push_failed";
  else if (stepFailed) status = "dispatch_outcome_unknown";
  else if (pushedCount > 0) status = "sent_to_fcm";
  else if (tokenCount === 0 && historyCount > 0) status = "no_push_tokens";
  else if (historyCount === 0 && skippedCount > 0) status = "no_eligible_recipients";
  else if (historyCount === 0 && skippedCount === 0) status = "already_processed";
  else status = "dispatch_outcome_unknown";

  const auditRecorded = await audit("store.launch_delivery_result", productId, null, {
    status,
    audience_count: userIds.length,
    attempted,
    history,
    tokens,
    pushed,
    push_failed: pushFailed,
    emailed,
    email_fallback_suppressed: emailed === 0,
    retry_suppressed: true,
  });

  return emptyOutcome(status, {
    audience_count: userIds.length,
    attempted,
    tokens,
    pushed,
    push_failed: pushFailed,
    emailed,
    email_fallback_suppressed: emailed === 0,
    audit_recorded: auditRecorded,
  });
}

/**
 * Publish side effects. Runs after the product is live; never throws.
 */
export async function onProductPublished(
  productId: string,
  _ctx: EffectsContext = {},
): Promise<{ ok: boolean; failed: string[]; steps: Record<string, unknown> }> {
  const steps: Record<string, unknown> = {};
  const failed: string[] = [];

  let product: Record<string, unknown> | null = null;
  try {
    product = await readProductForEffects(productId);
    if (!product) return { ok: false, failed: ["read"], steps };
    if (product.status !== "published" || product.is_active !== true ||
        product.catalog_visible !== true || product.archived_at) {
      return { ok: false, failed: ["not_public"], steps };
    }
  } catch (e) {
    await audit("store.publish_effects_failed", productId, null, {
      step: "read",
      error: (e as Error).message,
    });
    return { ok: false, failed: ["read"], steps };
  }

  try {
    steps.seo = await applySeo(product);
  } catch (e) {
    failed.push("seo");
    await audit("store.publish_effects_failed", productId, null, {
      step: "seo",
      error: (e as Error).message,
    });
  }

  // Re-read after the SEO patch so article generation sees the latest fields.
  // Both SQL writes merge under a row lock; if this read fails, the SEO patch
  // and launch claim still preserve unrelated metadata and fail closed on send.
  if (Array.isArray(steps.seo) && steps.seo.length > 0) {
    try {
      product = (await readProductForEffects(productId)) ?? product;
    } catch (e) {
      // Keep the earlier copy; the launch step's .is(launched_at, null) guard
      // still prevents a double stamp. Record it like every other step.
      await audit("store.publish_effects_failed", productId, null, {
        step: "reread",
        error: (e as Error).message,
      });
    }
  }

  try {
    const decision = await queueProductArticle(product);
    steps.article = decision;
    if (decision === "planning_unavailable") {
      failed.push("article");
      await audit("store.publish_effects_failed", productId, null, {
        step: "article_queue", error: "planning_unavailable",
      });
    }
  } catch (e) {
    failed.push("article");
    await audit("store.publish_effects_failed", productId, null, {
      step: "article",
      error: (e as Error).message,
    });
  }

  try {
    const launchOutcome = await queueLaunchAnnouncement(product);
    steps.launch = launchOutcome;
    if (
      !launchOutcome.audit_recorded ||
      [
        "already_attempted",
        "already_claimed",
        "claim_unknown",
        "audience_read_failed",
        "preference_read_failed",
        "already_processed",
        "no_push_tokens",
        "push_failed",
        "partial_push_failure",
        "dispatch_outcome_unknown",
      ].includes(launchOutcome.status)
    ) {
      failed.push("launch");
    }
  } catch (e) {
    failed.push("launch");
    await audit("store.publish_effects_failed", productId, null, {
      step: "launch",
      error: (e as Error).message,
    });
  }

  return { ok: failed.length === 0, failed, steps };
}

/**
 * Unpublish side effects: draft the auto article and stop promotion. Never throws.
 */
export async function onProductUnpublished(
  productId: string,
  _ctx: EffectsContext = {},
): Promise<{ ok: boolean; failed: string[]; steps: Record<string, unknown> }> {
  const steps: Record<string, unknown> = {};
  const failed: string[] = [];

  try {
    // Only explicitly agent-owned, unlocked articles follow catalog
    // visibility. A manual or ambiguous legacy article is independent
    // editorial content and must NEVER be silently unpublished.
    const { data: candidates, error: readError } = await supabaseAdmin
      .from("articles")
      .select("id,metadata,updated_at")
      .eq("product_id", productId)
      .eq("status", "published");
    if (readError) throw new Error(readError.message);
    let drafted = 0;
    for (const row of candidates ?? []) {
      const meta = asRecord(row.metadata);
      if (meta.auto !== true || meta.article_agent !== "product" || meta.manual_lock === true) continue;
      if (!row.updated_at) continue; // cannot safely CAS an unversioned row
      const { data: changed, error: updateError } = await supabaseAdmin
        .from("articles")
        .update({ status: "draft", published_at: null } as never)
        .eq("id", row.id)
        .eq("product_id", productId)
        .eq("status", "published")
        .eq("updated_at", row.updated_at)
        .select("id");
      if (updateError) throw new Error(updateError.message);
      drafted += (changed ?? []).length;
    }
    steps.article = { drafted, preserved: (candidates ?? []).length - drafted };
    await audit("store.article_drafted", productId, null, {
      drafted, preserved: (candidates ?? []).length - drafted,
    });
  } catch (e) {
    failed.push("article");
    await audit("store.publish_effects_failed", productId, null, {
      step: "unpublish_article",
      error: (e as Error).message,
    });
  }

  try {
    // Cancel anything queued for this product that has not gone out yet.
    // The queue is `notification_history` (dedupe_key + status + delivered_at).
    // Live rows today are only 'queued' | 'delivered' | 'failed', and the column
    // has NO check constraint, so 'cancelled' is a new value introduced here. The
    // delivery path selects 'queued', so moving a row out of 'queued' stops it.
    // Phase C verifies this against the real dispatcher.
    const { data, error } = await supabaseAdmin
      .from("notification_history")
      .update({ status: "cancelled" } as never)
      .eq("dedupe_key", `store_launch:${productId}`)
      .is("delivered_at", null)
      .neq("status", "cancelled")
      .select("id");
    if (error) throw new Error(error.message);
    steps.launch = { cancelled: (data ?? []).length };
  } catch (e) {
    failed.push("launch");
    await audit("store.publish_effects_failed", productId, null, {
      step: "unpublish_launch",
      error: (e as Error).message,
    });
  }

  return { ok: failed.length === 0, failed, steps };
}

/**
 * Back-compat for legacy admin product updates.
 * Reuses the existing, source-backed Article Brain queue on publish, and
 * the ONLY owner-guarded product article withdrawal on unpublish.
 * Never republishes templates, manually authored pages or locked drafts.
 */
export async function syncProductArticleVisibility(
  productSlug: string,
  purchasable: boolean,
): Promise<{ changed: number; reason?: string }> {
  try {
    const { data: product, error: pErr } = await supabaseAdmin
      .from("products")
      .select("id")
      .eq("slug", productSlug)
      .maybeSingle();
    if (pErr) return { changed: 0, reason: "source_unavailable" };
    if (!product?.id) return { changed: 0, reason: "product_not_found" };

    if (purchasable) {
      const source = await readProductForEffects(product.id);
      if (!source) return { changed: 0, reason: "source_unavailable" };
      const decision = await queueProductArticle(source);
      return { changed: 0, reason: decision };
    }

    const outcome = await onProductUnpublished(product.id);
    const detail = outcome.steps.article as { drafted?: number } | undefined;
    return {
      changed: detail?.drafted ?? 0,
      reason: outcome.failed.includes("article") ? "visibility_sync_unavailable" : undefined,
    };
  } catch {
    // Never leak a database or provider exception into a public product page.
    return { changed: 0, reason: "visibility_sync_unavailable" };
  }
}
