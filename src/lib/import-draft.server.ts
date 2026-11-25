import { buildImportDraftRow, type NormalizedImport } from "@/lib/product-import-normalize";
import { productSchema } from "@/lib/store-product-schema";
import { hashImportSource } from "@/lib/import-receipt";


// JSONB may reorder object keys. Code-unit sorting is independent of locale
// and distinguishes canonically equivalent but different Unicode keys.
function orderedJson(value: unknown): string | undefined {
  return JSON.stringify(value, (_key, v) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(Object.keys(v).sort().map(key => [key, v[key]]))
      : v);
}

type SavedDraft = { id: string; slug: string; title: string; recovered: boolean };
const variantFields=["size","color","sku","gtin","mpn"] as const;
function claimRows(claims:unknown) {
 if(!Array.isArray(claims)||claims.length>60||claims.some(v=>!v||typeof v!=="object"||Array.isArray(v)||
    variantFields.some(field=>!Object.hasOwn(v,field)||(v[field]!==null&&typeof v[field]!=="string"))))return null;
 return claims.map((v,sort)=>({size:v.size,color:v.color,sku:v.sku,price_cents:null,stock:0,sort,gtin:v.gtin,mpn:v.mpn}));
}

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
  // An empty expected set is still a claim about persisted variants.
  const expected=claimRows(claims);
  if(!expected)return false;
  try {
    const { data, error } = await admin.from("product_variants")
      .select("size,color,sku,price_cents,stock,sort,gtin,mpn")
      .eq("product_id", productId).order("sort", { ascending: true });
    if (error || !Array.isArray(data)) return false;
    if(data.some((v:any)=>!v||typeof v!=="object"||Array.isArray(v)||
       variantFields.some(field=>!Object.hasOwn(v,field)||(v[field]!==null&&typeof v[field]!=="string"))||
       !Object.hasOwn(v,"price_cents")||v.price_cents===undefined||
       !Object.hasOwn(v,"stock")||!Object.hasOwn(v,"sort")))return false;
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
  const sourceHash=await hashImportSource(normalized.sourceUrl);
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
        import_request: { version: 1, actor_id: userId, payload_hash: payloadHash, source_url_hash: sourceHash } },
    }).select("id, slug, title").single();
    if (!error && data) {
      if(typeof data.id!=="string"||data.id.toLowerCase()!==requestId.toLowerCase())throw new Error("Draft identity could not be confirmed");
      try {
        await insertDraftVariants(admin, data.id, normalized);
      } catch {
        throw new ImportDraftVariantsUnconfirmedError(data.id);
      }
      return {id:data.id,slug:data.slug,title:data.title,recovered:false};
    }

    if (error?.code !== "23505") throw new Error(error?.message ?? "Draft save could not be confirmed");

    // A concurrent/previous request can have committed despite a lost response.
    // Never upsert: a retry must not overwrite a draft the operator has edited.
    const existing = await admin.from("products").select("id, slug, title, metadata")
      .eq("id", requestId).maybeSingle();
    if (existing.error) throw new Error("Draft recovery could not be confirmed. Retry the same request.");
    if (existing.data) {
      if(typeof existing.data.id!=="string"||existing.data.id.toLowerCase()!==requestId.toLowerCase())throw new Error("Draft identity could not be confirmed");
      const receipt = existing.data.metadata?.import_request;
      if (receipt?.version !== 1 || receipt?.actor_id !== userId || receipt?.payload_hash !== payloadHash ||
          (receipt.source_url_hash!==undefined&&receipt.source_url_hash!==sourceHash)) {
        throw new Error("Import request conflicts with an existing product. Start a new preview.");
      }
      const stored=existing.data.metadata?.import;
      const storedClaims=claimRows(stored?.variant_claims),incomingClaims=claimRows(normalized.variants);
      if(!stored||stored.source_url!==normalized.sourceUrl||!storedClaims||!incomingClaims||
         orderedJson(stored.variant_claims)!==orderedJson(normalized.variants)){
        throw new Error("Import request conflicts with the stored source or variant claims. Review the existing draft.");
      }
      if (!(await verifyImportDraftVariants(admin, requestId, stored.variant_claims))) {
        throw new ImportDraftVariantsUnconfirmedError(requestId, true);
      }
      return { id: existing.data.id, slug: existing.data.slug, title: existing.data.title, recovered:true };
    }
    // No row with this request ID: only the random slug collided.
  }
  throw new Error("Draft slug collided repeatedly. Retry the same request.");
}
