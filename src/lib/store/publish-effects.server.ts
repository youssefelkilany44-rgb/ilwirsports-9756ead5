/**
 * Spec 019 FR-019-04/06/07/09 / T204 + T206 — publish side effects.
 *
 * Called by `publishProduct` / `unpublishProduct` AFTER the atomic RPC has
 * succeeded. Every step is best-effort: a failure is logged and audited and is
 * NEVER rethrown, because a broken article must not roll back a live product.
 *
 * Each step is independently retryable and idempotent:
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
): Promise<void> {
  try {
    await supabaseAdmin
      .from("store_audit_log")
      .insert({ actor, action, entity: AUDIT_ENTITY, entity_id: productId, after: after as never });
  } catch {
    // Auditing must never break the caller.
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

  const metadata = { ...asRecord(product.metadata), ...fill.metadata };
  const patch: Record<string, unknown> = { metadata };
  if (fill.faq) patch.faq = fill.faq;
  if (fill.pillars) patch.pillars = fill.pillars;

  const { error } = await supabaseAdmin
    .from("products")
    .update(patch as never)
    .eq("id", productId);
  if (error) throw new Error(error.message);

  await audit("store.seo_filled", productId, null, { fields: fill.filled });
  return fill.filled;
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

/** Step (c): queue the one-time launch announcement (T206). */
async function queueLaunchAnnouncement(product: Record<string, unknown>): Promise<boolean> {
  const productId = String(product.id);
  const meta = asRecord(product.metadata);
  if (typeof meta.launched_at === "string" && meta.launched_at) return false;

  // Claim the first-publish slot BEFORE notifying, so a crash cannot double-send.
  const nowIso = new Date().toISOString();
  const { error: stampError } = await supabaseAdmin
    .from("products")
    .update({ metadata: { ...meta, launched_at: nowIso } } as never)
    .eq("id", productId)
    .is("metadata->>launched_at", null);
  if (stampError) throw new Error(stampError.message);

  // Opted-in members only; notifyUsers itself enforces quiet hours, daily caps,
  // cooldowns and the dedupe key. We do not reimplement any of that here.
  const { data: audience, error: audError } = await supabaseAdmin
    .from("profiles_private")
    .select("id")
    .eq("notif_promos", true)
    .limit(5000);
  if (audError) throw new Error(audError.message);
  const userIds = (audience ?? []).map((r) => (r as { id: string }).id);
  if (!userIds.length) {
    await audit("store.launch_queued", productId, null, { audience: 0, skipped: "no_opted_in_members" });
    return false;
  }

  const productUrl = `/product/${String(product.slug)}`;
  const summary =
    typeof product.description === "string" && product.description.trim()
      ? product.description.trim().replace(/\s+/g, " ").slice(0, 200)
      : "";

  const { notifyUsers } = await import("@/lib/notify.server");
  await notifyUsers({
    userIds,
    category: "promos",
    title: `New in the ILWIR store: ${String(product.title)}`,
    body: "Fresh on ILWIR Sports — take a look.",
    url: productUrl,
    source: "store.launch",
    dedupeKey: `store_launch:${productId}`,
    // Registry event → the 'new-arrival' email template for members who end up
    // on the email leg (no push token). notifyUsers still owns prefs and caps.
    event: "store_launch",
    emailDataBuilder: () => ({
      productTitle: String(product.title),
      productUrl: `https://ilwirsports.app${productUrl}`,
      productSummary: summary,
      unsubscribeUrl: "https://ilwirsports.app/settings/notifications",
    }),
  });
  await audit("store.launch_queued", productId, null, { audience: userIds.length });
  return true;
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

  // Re-read after the SEO write. The launch step stamps metadata.launched_at by
  // writing the WHOLE metadata object, so building it from the pre-SEO copy
  // erased every field applySeo had just filled (Phase C review). If the
  // re-read fails, fall back to the copy we have rather than skipping steps.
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
    steps.launch = await queueLaunchAnnouncement(product);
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
