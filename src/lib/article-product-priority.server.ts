/**
 * Spec036 R212 — bounded, request-scoped, source-grounded product-first
 * scheduling preflight. Not an event queue and not a second publisher.
 *
 * A newly buyable public catalog item with verified description and hero but
 * NO existing article may take the ONE paid-generation opportunity on the
 * next hourly cron tick, instead of always losing to a general sports guide.
 * Final article generation still goes through existing owner locks, verified
 * product source checks, unique IDs, durable AI claim and CMS readiness.
 *
 * Never writes or calls AI, never caches Promises across Worker requests.
 * When inventory is unavailable we return null and let the normal editorial
 * lane proceed (without guessing that no products exist).
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { productEvidenceReady, type AutoProduct } from "@/lib/article-autopilot-policy";
import { boundedDailyLimit, malaysiaDate } from "@/lib/article-agent-budget.server";

type Db = typeof supabaseAdmin;

export function selectUnwrittenEligibleProduct(
  products: readonly AutoProduct[],
  authoredProductIds: readonly (string | null | undefined)[],
): string | null {
  const owned = new Set(authoredProductIds.filter((v): v is string => typeof v === "string"));
  for (const product of products) {
    if (!productEvidenceReady(product).publish) continue;
    if (!product.id || owned.has(product.id)) continue;
    return product.id;
  }
  return null;
}

/**
 * Two bounded source reads; a past owner-written draft counts as authored, so
 * nothing here can give another agent permission to "adopt" that prose.
 */
export async function eligibleUnwrittenProductId(
  db: Db = supabaseAdmin,
  dailyAiLimit = 10,
): Promise<string | null> {
  // A spent product ledger must NOT starve the next eligible public guide.
  // Read the ledger; NEVER create or reclaim a slot during this preflight.
  const limit = boundedDailyLimit(dailyAiLimit);
  if (limit < 1) return null;
  const { data: claimed, error: ledgerError } = await db.from("article_agent_runs" as never)
    .select("slot").eq("kind", "product").eq("run_day", malaysiaDate())
    .order("slot", { ascending: true }).limit(limit);
  if (ledgerError || (claimed ?? []).length >= limit) return null;
  const { data: rawProducts, error: sourceError } = await db.from("products")
    .select("id,title,slug,description,status,is_active,archived_at,catalog_visible,thumb_url,primary_media,product_images(url,position)")
    .eq("status", "published").eq("is_active", true).eq("catalog_visible", true)
    .is("archived_at", null)
    .order("updated_at", { ascending: false }).limit(40);
  if (sourceError) return null;
  const products = (rawProducts ?? []) as AutoProduct[];
  const eligible = products.filter(product => productEvidenceReady(product).publish);
  if (!eligible.length) return null;
  const ids = eligible.map(product => product.id).filter((id): id is string => !!id);
  if (!ids.length) return null;
  // Query all article statuses, including manual/agent drafts and unpublished:
  // a generated guide should NEVER take over an existing product article.
  const { data: existing, error: inventoryError } = await db.from("articles")
    .select("product_id").in("product_id", ids).limit(200);
  if (inventoryError) return null;
  return selectUnwrittenEligibleProduct(eligible, (existing ?? []).map(row => row.product_id));
}
