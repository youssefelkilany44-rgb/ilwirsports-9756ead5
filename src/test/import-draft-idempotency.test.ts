import { describe, expect, it } from "vitest";
import { normalizeImportedProduct } from "@/lib/product-import-normalize";
import { persistImportDraft } from "@/lib/import-draft.server";
import { hashImportSource } from "@/lib/import-receipt";

const requestId = "7ec654f2-7a86-4c54-bd5c-a9a26803f7a2";
const facts = () => normalizeImportedProduct({ url: "https://supplier.example/product", title: "Match Jersey",
  description: "A jersey for match day.", images: [], price_cents: 4000, currency: "MYR",
  brand: null, product_type: null, gtin: null, mpn: null });
const factsWithVariant = () => ({ ...facts(), variants: [{ size: "M", color: null, sku: "SKU-M",
  supplierPriceCents: 4000, stockClaim: 5, gtin: null, mpn: null, rawOptions: {}, sourceVariantId: null }] });

function database({ loseResponse = false, insertError = false, readError = false, variantError = false, variantReadError = false,wrongInsertId = false,wrongReadId = false } = {}) {
  const rows = new Map<string, any>();
  const variants: any[] = [];
  let lost = false;
  return { rows, variants, from: (table: string) => table === "product_variants" ? {
    insert: async (values: any[]) => {
      if (variantError) return { error: { code: "55P03", message: "[product_busy] retry" } };
      variants.push(...structuredClone(values));
      return { error: null };
    },
    select: () => ({ eq: (_key: string, id: string) => ({ order: async () => ({
      data: variantReadError ? null : variants.filter((v) => v.product_id === id),
      error: variantReadError ? { message: "unavailable" } : null,
    }) }) }),
  } : ({
    insert: (row: any) => ({ select: () => ({ single: async () => {
      if (insertError) return { data: null, error: { code: "08006", message: "unavailable" } };
      if (rows.has(row.id)) return { data: null, error: { code: "23505" } };
      rows.set(row.id, structuredClone(row));
      if (loseResponse && !lost) { lost = true; return { data: null, error: { code: "08006", message: "response lost" } }; }
      return { data: { id: wrongInsertId?"unrelated":row.id, slug: row.slug, title: row.title }, error: null };
    } }) }),
    select: () => ({ eq: (_key: string, id: string) => ({ maybeSingle: async () => ({
      data: readError ? null : wrongReadId&&rows.has(id)?{...rows.get(id),id:"unrelated"}:rows.get(id) ?? null,
      error: readError ? { message: "unavailable" } : null,
    }) }) }),
  }) };
}

describe("import draft persisted request identity", () => {
  it("keeps one hidden draft when two requests race", async () => {
    const db = database();
    const payload = facts();
    const [a, b] = await Promise.all([
      persistImportDraft(db, "staff-a", requestId, payload),
      persistImportDraft(db, "staff-a", requestId, payload),
    ]);
    expect(a).toMatchObject({id:requestId,slug:b.slug,title:b.title});
    expect([a.recovered,b.recovered].sort()).toEqual([false,true]);
    expect(db.rows.size).toBe(1);
    expect(db.rows.get(requestId)).toMatchObject({ is_active: false, catalog_visible: false,
      status: "draft", price_cents: 0, metadata: { import: { supplier_price_cents: 4000 } } });
  });

  it("records exact source hash without changing the existing receipt version",async()=>{
    const db=database();const payload=facts();
    await persistImportDraft(db,"staff-a",requestId,payload);
    const receipt=db.rows.get(requestId).metadata.import_request;
    expect(receipt).toMatchObject({version:1,actor_id:"staff-a",source_url_hash:await hashImportSource(payload.sourceUrl)});
    expect(receipt.payload_hash).toMatch(/^[a-f0-9]{64}$/);
    // Historical full-payload duplicate recovery is still supported.
    delete receipt.source_url_hash;
    await expect(persistImportDraft(db,"staff-a",requestId,payload)).resolves.toMatchObject({id:requestId});
    receipt.source_url_hash=await hashImportSource("https://example.invalid/other");
    await expect(persistImportDraft(db,"staff-a",requestId,payload)).rejects.toThrow("conflicts");
  });
  it("rejects mismatched returned identities before writing variants or reporting recovery",async()=>{
    const wrong=database({wrongInsertId:true});
    await expect(persistImportDraft(wrong,"staff-a",requestId,factsWithVariant())).rejects.toThrow("Draft identity could not be confirmed");
    expect(wrong.variants).toHaveLength(0);
    const wrongRecovery=database({wrongReadId:true});
    await persistImportDraft(wrongRecovery,"staff-a",requestId,facts());
    await expect(persistImportDraft(wrongRecovery,"staff-a",requestId,facts())).rejects.toThrow("Draft identity could not be confirmed");
    expect(wrongRecovery.rows.size).toBe(1);
  });
  it("rejects inconsistent stored source and malformed original variant metadata on duplicate recovery",async()=>{
    const db=database();const payload=factsWithVariant();
    await persistImportDraft(db,"staff-a",requestId,payload);
    const row=db.rows.get(requestId);
    const original=structuredClone(row.metadata.import);
    for(const imported of [undefined,{...original,source_url:"https://example.invalid/other"},{...original,variant_claims:[[]]},{...original,variant_claims:[]},{...original,variant_claims:[{...original.variant_claims[0],stockClaim:99}]},{...original,variant_claims:[{...original.variant_claims[0],supplierPriceCents:1234}]}]){
      row.metadata.import=imported;
      await expect(persistImportDraft(db,"staff-a",requestId,payload)).rejects.toThrow("conflicts");
      expect(db.rows.size).toBe(1);expect(db.variants).toHaveLength(1);
    }
    row.metadata.import=original;
    expect((await persistImportDraft(db,"staff-a",requestId,payload)).recovered).toBe(true);
    expect(db.variants).toHaveLength(1);
  });
  it("accepts reordered JSONB option keys without conflating distinct Unicode keys",async()=>{
    const db=database();const payload=factsWithVariant();
    payload.variants[0].rawOptions={"\u00e9":"one","e\u0301":"two"};
    await persistImportDraft(db,"staff-a",requestId,payload);
    const stored=db.rows.get(requestId).metadata.import.variant_claims[0];
    stored.rawOptions={"e\u0301":"two","\u00e9":"one"};
    expect((await persistImportDraft(db,"staff-a",requestId,payload)).recovered).toBe(true);
    stored.rawOptions={"e\u0301":"one","\u00e9":"two"};
    await expect(persistImportDraft(db,"staff-a",requestId,payload)).rejects.toThrow("conflicts");
  });
  it("recovers a committed draft after its response was lost", async () => {
    const db = database({ loseResponse: true });
    const payload = facts();
    await expect(persistImportDraft(db, "staff-a", requestId, payload)).rejects.toThrow("response lost");
    expect(db.rows.size).toBe(1);
    const saved = await persistImportDraft(db, "staff-a", requestId, { ...payload, fetchedAt: "2099-01-01" });
    expect(saved.id).toBe(requestId);
    expect(db.rows.size).toBe(1);
  });

  it("does not overwrite a draft edited after the first save", async () => {
    const db = database();
    const payload = facts();
    await persistImportDraft(db, "staff-a", requestId, payload);
    db.rows.get(requestId).title = "Owner edited this";
    expect((await persistImportDraft(db, "staff-a", requestId, payload)).title).toBe("Owner edited this");
  });

  it("rejects another staff actor reusing a request id", async () => {
    const db = database();
    const payload = facts();
    await persistImportDraft(db, "staff-a", requestId, payload);
    await expect(persistImportDraft(db, "staff-b", requestId, payload)).rejects.toThrow("conflicts");
    expect(db.rows.size).toBe(1);
  });

  it("rejects changed facts under the same request id", async () => {
    const db = database();
    const payload = facts();
    await persistImportDraft(db, "staff-a", requestId, payload);
    await expect(persistImportDraft(db, "staff-a", requestId, { ...payload, title: "Other" })).rejects.toThrow("conflicts");
    expect(db.rows.get(requestId).title).toBe(payload.title);
  });

  it("cannot adopt an unrelated existing product", async () => {
    const db = database();
    db.rows.set(requestId, { id: requestId, title: "Live product", metadata: {} });
    await expect(persistImportDraft(db, "staff-a", requestId, facts())).rejects.toThrow("conflicts");
    expect(db.rows.get(requestId).title).toBe("Live product");
  });

  it("does not invent success when the write or recovery read fails", async () => {
    const db = database({ insertError: true });
    await expect(persistImportDraft(db, "staff-a", requestId, facts())).rejects.toThrow("unavailable");
    expect(db.rows.size).toBe(0);
    const recovery = database({ readError: true });
    recovery.rows.set(requestId, { id: requestId });
    await expect(persistImportDraft(recovery, "staff-a", requestId, facts())).rejects.toThrow("recovery could not be confirmed");
  });

  it("preserves the inactive draft and refuses both initial success and replay when variant insertion fails", async () => {
    const db = database({ variantError: true });
    for (let attempt = 0; attempt < 2; attempt++) {
      await expect(persistImportDraft(db, "staff-a", requestId, factsWithVariant()))
        .rejects.toThrow(new RegExp(`\\[draft_variants_unconfirmed\\].*${requestId}.*draft.*variant`, "i"));
    }
    expect(db.rows.size).toBe(1);
    expect(db.rows.get(requestId)).toMatchObject({ is_active: false, status: "draft", catalog_visible: false });
    expect(db.variants).toHaveLength(0);
  });

  it("only reports a variant-bearing replay as successful when the saved variants are confirmed", async () => {
    const db = database();
    await expect(persistImportDraft(db, "staff-a", requestId, factsWithVariant())).resolves.toMatchObject({ id: requestId });
    await expect(persistImportDraft(db, "staff-a", requestId, factsWithVariant())).resolves.toMatchObject({ id: requestId });
    db.variants[0].size = "L";
    await expect(persistImportDraft(db, "staff-a", requestId, factsWithVariant())).rejects.toThrow(/draft_variants_unconfirmed/i);
  });

  it("fails closed if saved variants cannot be read on replay", async () => {
    const db = database({ variantReadError: true });
    await persistImportDraft(db, "staff-a", requestId, factsWithVariant());
    await expect(persistImportDraft(db, "staff-a", requestId, factsWithVariant())).rejects.toThrow(/draft_variants_unconfirmed/i);
  });

  it("does not overwrite normal stock, price, or sort edits while reporting an unconfirmed replay", async () => {
    const db = database();
    await persistImportDraft(db, "staff-a", requestId, factsWithVariant());
    Object.assign(db.variants[0], { stock: 5, price_cents: 5000, sort: 3 });
    await expect(persistImportDraft(db, "staff-a", requestId, factsWithVariant())).rejects.toThrow(/draft_variants_unconfirmed/i);
    expect(db.variants[0]).toMatchObject({ stock: 5, price_cents: 5000, sort: 3 });
  });
});
