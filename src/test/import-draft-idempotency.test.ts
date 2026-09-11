import { describe, expect, it } from "vitest";
import { normalizeImportedProduct } from "@/lib/product-import-normalize";
import { persistImportDraft } from "@/lib/import-draft.server";

const requestId = "7ec654f2-7a86-4c54-bd5c-a9a26803f7a2";
const facts = () => normalizeImportedProduct({ url: "https://supplier.example/product", title: "Match Jersey",
  description: "A jersey for match day.", images: [], price_cents: 4000, currency: "MYR",
  brand: null, product_type: null, gtin: null, mpn: null });

function database({ loseResponse = false, insertError = false, readError = false } = {}) {
  const rows = new Map<string, any>();
  let lost = false;
  return { rows, from: (_table: string) => ({
    insert: (row: any) => ({ select: () => ({ single: async () => {
      if (insertError) return { data: null, error: { code: "08006", message: "unavailable" } };
      if (rows.has(row.id)) return { data: null, error: { code: "23505" } };
      rows.set(row.id, structuredClone(row));
      if (loseResponse && !lost) { lost = true; return { data: null, error: { code: "08006", message: "response lost" } }; }
      return { data: { id: row.id, slug: row.slug, title: row.title }, error: null };
    } }) }),
    select: () => ({ eq: (_key: string, id: string) => ({ maybeSingle: async () => ({
      data: readError ? null : rows.get(id) ?? null,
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
    expect(a).toEqual(b);
    expect(db.rows.size).toBe(1);
    expect(db.rows.get(requestId)).toMatchObject({ is_active: false, catalog_visible: false,
      status: "draft", price_cents: 0, metadata: { import: { supplier_price_cents: 4000 } } });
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
});
