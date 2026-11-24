import { buildImportDraftRow, type NormalizedImport } from "@/lib/product-import-normalize";
import { productSchema } from "@/lib/store-product-schema";

type SavedDraft = { id: string; slug: string; title: string };

export class ImportDraftVariantsUnconfirmedError extends Error {
  constructor(productId: string, existing = false) {
    super(existing
      ? `[draft_variants_unconfirmed] Draft ${productId} exists, but its current variants could not be verified against the original import — open the draft and review its variants before publishing or retrying.`
      : `[draft_variants_unconfirmed] Draft ${productId} was saved, but its requested variants could not be confirmed — open the draft and retry saving its variants before publishing.`);
    this.name = "ImportDraftVariantsUnconfirmedError";
  }
}

/** Confirm the original reviewed claims still match the saved draft, without modifying it. */
export async function verifyImportDraftVariants(
  admin: { from: (table: string) => any }, productId: string, claims: unknown,
): Promise<boolean> {
  if (!Array.isArray(claims) || claims.length > 60) return false;
  if (claims.length === 0) return true;
  if (claims.some((v) => !v || typeof v !== "object" ||
    [v.size, v.color, v.sku, v.gtin, v.mpn].some((field) => field != null && typeof field !== "string"))) return false;
  const expected = claims.map((v, sort) => ({
    size: v.size ?? null, color: v.color ?? null, sku: v.sku ?? null,
    price_cents: null, stock: 0, sort, gtin: v.gtin ?? null, mpn: v.mpn ?? null,
  }));
  try {
    const { data, error } = await admin.from("product_variants")
      .select("size,color,sku,price_cents,stock,sort,gtin,mpn")
      .eq("product_id", productId).order("sort", { ascending: true });
    if (error || !Array.isArray(data)) return false;
    const actual = data.map((v: any) => ({
      size: v.size ?? null, color: v.color ?? null, sku: v.sku ?? null,
      price_cents: v.price_cents ?? null, stock: v.stock ?? null, sort: v.sort ?? null,
      gtin: v.gtin ?? null, mpn: v.mpn ?? null,
    }));
    return JSON.stringify(actual) === JSON.stringify(expected);
  } catch {
    return false;
  }
}

/**
 * Persist imported variations onto the draft.
 *
 * Source stock is a CLAIM, so every row lands at stock 0 and the claim stays in
 * product metadata. A publish blocker forces a human to confirm real stock —
 * an import must never make the store sell inventory nobody counted.
 * A variant write failure leaves the reviewed draft in place but must surface.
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
  if (error) throw error;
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
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(facts)));
  const payloadHash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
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
      try {
        await insertDraftVariants(admin, data.id, normalized);
      } catch {
        throw new ImportDraftVariantsUnconfirmedError(data.id);
      }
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
      if (!(await verifyImportDraftVariants(admin, requestId, normalized.variants))) {
        throw new ImportDraftVariantsUnconfirmedError(requestId, true);
      }
      return { id: existing.data.id, slug: existing.data.slug, title: existing.data.title };
    }
    // No row with this request ID: only the random slug collided.
  }
  throw new Error("Draft slug collided repeatedly. Retry the same request.");
}
