// 025 S007 — store_retry_import success paths. The real retry tool, the real import-status lookup and the real
// marketplace import handler run against an in-memory products table. Only the network extractor and the draft
// write are stubbed, so the test can prove: an existing request returns its draft untouched, a new request writes
// exactly one draft, nothing is published, and a non-admin is refused before any read.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import retry from "@/lib/mcp/tools/store-retry-import";
import {hashImportSource} from "@/lib/import-receipt";

const h = vi.hoisted(() => ({
  products: [] as Array<Record<string, any>>,
  variants: [] as Array<Record<string, any>>,
  extract: vi.fn(),
  persist: vi.fn(),
  requireAdmin: vi.fn(async (): Promise<any> => ({ ok: true, userId: "admin-1" })),
}));

vi.mock("@/lib/product-import.functions", () => ({ extractProductImportPreview: h.extract }));
vi.mock("@/lib/import-draft.server", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/import-draft.server")>(),
  persistImportDraft:h.persist,
}));

vi.mock("@/lib/mcp/tools/_admin", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/mcp/tools/_admin")>();
  return {
    ...real,
    requireAdmin: h.requireAdmin,
    guardError: (g: { code: string; error: string }) => ({
      isError: true,
      structuredContent: { error: { code: g.code, message: g.error } },
    }),
    supabaseServiceRole: () => ({
      from: (table: string) => {
        let id: unknown = null;
        const c: any = {};
        c.select = () => c;
        c.eq = (_col: string, v: unknown) => {
          id = v;
          return c;
        };
        c.order = async () => ({data:table==="product_variants"?h.variants.filter(r=>r.product_id===id):[],error:null});
        c.maybeSingle = async () => {
          const rows = table === "products" ? h.products : [];
          return { data: rows.find((r) => r.id === id) ?? null, error: null };
        };
        return c;
      },
    }),
  };
});

const URL_ = "https://brand.example/products/boot";
const receipt=async()=>({version:1,actor_id:"admin-1",payload_hash:"a".repeat(64),source_url_hash:await hashImportSource(URL_)});
const RETRY_ID = "44444444-4444-4444-8444-444444444444";
const ORIGINAL_ID = "55555555-5555-4555-8555-555555555555";

const preview = {
  title: "Trail Boot",
  description: "A boot.",
  images: ["https://brand.example/boot.jpg"],
  price_cents: null,
  currency: null,
  brand: null,
  product_type: null,
  gtin: null,
  mpn: null,
  degraded: true,
  message: null,
  attempts: [],
  recovery: [],
  canonical: {
    source_provider: "generic",
    title: "Trail Boot",
    description: "A boot.",
    images: ["https://brand.example/boot.jpg"],
    supplier_price_cents: null,
    currency: null,
    variants: [],
    gtin: null,
    mpn: null,
    stock_signal: null,
    shipping_facts: null,
    confidence: 0.4,
    extractor: "direct_html",
    warnings: [],
    source_product_id: null,
    source_url: URL_,
  },
};

async function run(input: Record<string, unknown>) {
  const parsed = z.object((retry as any).inputSchema).parse({ url: URL_, ...input });
  return (retry as any).handler(parsed, {} as any);
}

beforeEach(() => {
  h.products = [];
  h.variants = [];
  h.extract.mockReset();
  h.extract.mockResolvedValue(preview);
  h.persist.mockReset();
  h.persist.mockResolvedValue({ id: RETRY_ID, slug: "trail-boot", title: "Trail Boot" });
  h.requireAdmin.mockResolvedValue({ ok: true, userId: "admin-1" });
});

describe("025 S007 store_retry_import", () => {
  it("refuses a non-admin before reading or extracting anything", async () => {
    h.requireAdmin.mockResolvedValueOnce({ ok: false, code: "forbidden", error: "Admins only." });

    const result = await run({ retry_request_id: RETRY_ID });

    expect(result.isError).toBe(true);
    expect(h.extract).not.toHaveBeenCalled();
    expect(h.persist).not.toHaveBeenCalled();
  });

  it("with an original request that already made a draft, returns that draft unchanged and creates nothing", async () => {
    h.products.push({
      id: ORIGINAL_ID,
      slug: "existing-boot",
      status: "draft",
      is_active: false,
      metadata: { import_request: await receipt(), import: { source_url: URL_, variant_claims: [] } },
    });

    const result = await run({ original_request_id: ORIGINAL_ID, retry_request_id: RETRY_ID });

    expect(result.structuredContent.retried).toBe(false);
    expect(result.structuredContent.reason).toBe("draft_already_exists");
    expect(result.structuredContent.draft_id).toBe(ORIGINAL_ID);
    expect(h.extract).not.toHaveBeenCalled();
    expect(h.persist).not.toHaveBeenCalled();
    expect(h.products[0].is_active).toBe(false);
  });

  it("a new retry request id creates exactly one private draft, reported as unpublished", async () => {
    // Spec 025 S013: retry follows the same preview-then-confirm protocol as
    // the other import entries, so the write needs the explicit confirm.
    const result = await run({
      original_request_id: null,
      retry_request_id: RETRY_ID,
      confirm: true,
    });

    expect(h.extract).toHaveBeenCalledTimes(1);
    expect(h.persist).toHaveBeenCalledTimes(1);
    expect(h.persist.mock.calls[0][2]).toBe(RETRY_ID);
    expect(result.isError).toBeFalsy();
    expect(result.structuredContent.published).toBe(false);
    expect(result.structuredContent.draft_id).toBe(RETRY_ID);
    expect(result.structuredContent.extraction_status).toBe("partial");
  });

  it("uses the apify_actor extractor by default and honours a preferred extractor", async () => {
    await run({ retry_request_id: RETRY_ID });
    expect(h.extract.mock.calls[0][1]).toEqual({ preferredExtractor: "apify_actor" });

    h.extract.mockClear();
    await run({ retry_request_id: RETRY_ID, preferred_extractor: "direct_html" });
    expect(h.extract.mock.calls[0][1]).toEqual({ preferredExtractor: "direct_html" });
  });

  it("refuses replay when empty recorded claims disagree with persisted variants",async()=>{
    h.products.push({id:RETRY_ID,slug:"again",status:"draft",is_active:false,metadata:{import_request:await receipt(),import:{source_url:URL_,variant_claims:[]}}});
    h.variants.push({product_id:RETRY_ID,size:"M",sort:0});
    const result=await run({retry_request_id:RETRY_ID});
    expect(result.structuredContent.error.code).toBe("draft_variants_unconfirmed");
    expect(h.extract).not.toHaveBeenCalled();
    expect(h.persist).not.toHaveBeenCalled();
  });
  it("when the retry id is already a draft, the import replays it and writes nothing new", async () => {
    h.products.push({
      id: RETRY_ID,
      slug: "again",
      status: "draft",
      is_active: false,
      metadata: { import_request: await receipt(), import: { source_url: URL_, variant_claims: [] } },
    });

    const result = await run({ retry_request_id: RETRY_ID });

    expect(result.structuredContent.idempotent_replay).toBe(true);
    expect(h.extract).not.toHaveBeenCalled();
    expect(h.persist).not.toHaveBeenCalled();
  });
});
