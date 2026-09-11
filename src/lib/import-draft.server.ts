import { createHash } from "node:crypto";
import { buildImportDraftRow, type NormalizedImport } from "@/lib/product-import-normalize";
import { productSchema } from "@/lib/store-product-schema";

type SavedDraft = { id: string; slug: string; title: string };

/**
 * Persist imported variations onto the draft.
 *
 * Source stock is a CLAIM, so every row lands at stock 0 and the claim stays in
 * product metadata. A publish blocker forces a human to confirm real stock —
 * an import must never make the store sell inventory nobody counted.
 * Best effort: a variant write failure must not lose the reviewed draft.
 */
async function insertDraftVariants(
  admin: { from: (table: string) => any },
  productId: string,
  normalized: NormalizedImport,
): Promise<void> {
  if (!normalized.variants?.length) return;
  const rows = normalized.variants.map((v, index) => ({
    product_id: productId,
    size: v.size,
    color: v.color,
    sku: v.sku,
    price_cents: null,
    stock: 0,
    sort: index,
    gtin: v.gtin,
    mpn: v.mpn,
  }));
  const { error } = await admin.from("product_variants").insert(rows);
  if (error) console.error("[import-draft] variant insert failed", error.message);
}


/** Caller must authorize Store staff before entering this server-only write. */
export async function persistImportDraft(
  admin: { from: (table: string) => any },
  userId: string,
  requestId: string,
  normalized: NormalizedImport,
): Promise<SavedDraft> {
  // Fetch time can change between retries; product facts must not.
  const { fetchedAt: _fetchedAt, ...facts } = normalized;
  const payloadHash = createHash("sha256").update(JSON.stringify(facts)).digest("hex");
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const row = buildImportDraftRow(normalized, crypto.randomUUID());
    const { validation_intent: _intent, ...productData } = productSchema.parse(row);
    const { data, error } = await admin.from("products").insert({
      ...productData,
      id: requestId,
      is_active: false,
      status: "draft",
      catalog_visible: false,
      metadata: { ...productData.metadata,
        import_request: { version: 1, actor_id: userId, payload_hash: payloadHash } },
    }).select("id, slug, title").single();
    if (!error && data) {
      await insertDraftVariants(admin, data.id, normalized);
      return data;
    }

    if (error?.code !== "23505") throw new Error(error?.message ?? "Draft save could not be confirmed");

    // A concurrent/previous request can have committed despite a lost response.
    // Never upsert: a retry must not overwrite a draft the operator has edited.
    const existing = await admin.from("products").select("id, slug, title, metadata")
      .eq("id", requestId).maybeSingle();
    if (existing.error) throw new Error("Draft recovery could not be confirmed. Retry the same request.");
    if (existing.data) {
      const receipt = existing.data.metadata?.import_request;
      if (receipt?.version !== 1 || receipt?.actor_id !== userId || receipt?.payload_hash !== payloadHash) {
        throw new Error("Import request conflicts with an existing product. Start a new preview.");
      }
      return { id: existing.data.id, slug: existing.data.slug, title: existing.data.title };
    }
    // No row with this request ID: only the random slug collided.
  }
  throw new Error("Draft slug collided repeatedly. Retry the same request.");
}
