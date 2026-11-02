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
 *   - The article upserts on `product_id`; an owner-edited article (auto=false)
 *     is never touched.
 *   - The launch announcement is guarded by `products.metadata.launched_at` and
 *     carries dedupeKey `store_launch:<id>`, so it can fire at most once.
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { fillProductSeo, type ProductSeoProduct } from "@/lib/store/product-seo";
import { buildProductArticle } from "@/lib/store/product-article-template";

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
      "id, slug, title, description, product_kind, billing_model, price_cents, compare_at_price_cents, currency, external_url, delivery_method, fulfillment_type, download_limit, inventory_policy, metadata, faq, pillars, status, is_active",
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

/** Step (b): upsert the auto article on `product_id`. */
async function upsertProductArticle(
  product: Record<string, unknown>,
): Promise<"created" | "updated" | "skipped_manual" | "unchanged"> {
  const productId = String(product.id);

  const { data: existing, error: readError } = await supabaseAdmin
    .from("articles")
    .select("id, metadata, status")
    .eq("product_id", productId)
    .maybeSingle();
  if (readError) throw new Error(readError.message);

  const existingMeta = asRecord(existing?.metadata);
  // A hand-edited article is never auto-published or overwritten.
  if (existing && existingMeta.auto === false) return "skipped_manual";

  const draft = buildProductArticle(product as never);
  const nowIso = new Date().toISOString();
  const metadata = { ...existingMeta, auto: true, product_slug: draft.slug };

  if (existing) {
    if (existing.status === "published") return "unchanged";
    const { error } = await supabaseAdmin
      .from("articles")
      .update({ status: "published", published_at: nowIso, metadata } as never)
      .eq("id", existing.id);
    if (error) throw new Error(error.message);
    await audit("store.article_published", productId, null, { article_id: existing.id });
    return "updated";
  }

  const { data: created, error } = await supabaseAdmin
    .from("articles")
    .insert({
      product_id: productId,
      sport_slug: "store",
      title: draft.title,
      slug: draft.slug,
      body_md: draft.body_md,
      excerpt: draft.excerpt,
      seo_title: draft.seo_title,
      meta_description: draft.meta_description,
      faq: draft.faq as never,
      status: "published",
      published_at: nowIso,
      metadata,
    } as never)
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  await audit("store.article_published", productId, null, { article_id: created?.id, created: true });
  return "created";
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
    steps.article = await upsertProductArticle(product);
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
    const { data, error } = await supabaseAdmin
      .from("articles")
      .update({ status: "draft" } as never)
      .eq("product_id", productId)
      .eq("status", "published")
      .select("id");
    if (error) throw new Error(error.message);
    steps.article = { drafted: (data ?? []).length };
    await audit("store.article_drafted", productId, null, { drafted: (data ?? []).length });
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
 * Back-compat wrapper. Previously matched the article by an ILIKE on the PDP
 * path (fragile across slug renames); it now matches on `product_id`, and it
 * only ever touches auto-generated articles.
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
    if (pErr) return { changed: 0, reason: pErr.message };
    if (!product?.id) return { changed: 0, reason: "product_not_found" };

    const nextStatus = purchasable ? "published" : "draft";
    const previousStatus = purchasable ? "draft" : "published";

    const { data: rows, error } = await supabaseAdmin
      .from("articles")
      .select("id, metadata")
      .eq("product_id", product.id)
      .eq("status", previousStatus);
    if (error) return { changed: 0, reason: error.message };

    const ids = (rows ?? [])
      .filter((r) => asRecord((r as { metadata?: unknown }).metadata).auto !== false)
      .map((r) => (r as { id: string }).id);
    if (!ids.length) return { changed: 0, reason: "no_matching_articles" };

    const patch = purchasable
      ? { status: nextStatus, published_at: new Date().toISOString() }
      : { status: nextStatus };

    const { error: upErr } = await supabaseAdmin
      .from("articles")
      .update(patch as never)
      .in("id", ids);
    if (upErr) return { changed: 0, reason: upErr.message };
    return { changed: ids.length };
  } catch (e) {
    return { changed: 0, reason: (e as Error)?.message ?? "unknown_error" };
  }
}
