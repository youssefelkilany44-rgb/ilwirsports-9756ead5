/**
 * Spec 025 S013 (audit rows 2a/2b) — one import protocol, not two.
 *
 * `import_product_url_as_draft` previewed and then required `confirm=true`.
 * `store_import_marketplace_product` wrote the draft immediately, and
 * `store_retry_import` delegated to it. Same job, two agent experiences.
 *
 * Owner decision (OWNER_DECISIONS §E, 2026-10-27): marketplace import tools use
 * ONE preview-then-confirm workflow for inactive drafts. This test pins that:
 * no import entry point writes on the first call, every one of them creates an
 * inactive draft on confirm, and none of them can publish.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  db: null as ReturnType<typeof createMockDb> | null,
  extract: vi.fn(),
  importStatus: vi.fn(),
  persist: vi.fn(),
}));

vi.mock("@/lib/mcp/tools/_admin", async () => {
  const actual =
    await vi.importActual<typeof import("@/lib/mcp/tools/_admin")>("@/lib/mcp/tools/_admin");
  return {
    ...actual,
    requireAdmin: vi.fn(async () => ({ ok: true as const, userId: "admin-user" })),
    supabaseServiceRole: vi.fn(() => state.db),
  };
});

vi.mock("@/lib/mcp/import-status.server", () => ({
  importStatusFor: state.importStatus,
  recoveryLabels: (r: unknown) => r,
}));

vi.mock("@/lib/product-import.functions", () => ({
  extractProductImportPreview: state.extract,
}));

vi.mock("@/lib/product-import-normalize", () => ({
  normalizeImportedProduct: (input: Record<string, unknown>) => ({
    title: input.title,
    description: input.description,
    images: input.images,
    supplierPriceCents: input.price_cents,
    currency: input.currency,
    variants: input.variants,
    sourceProductId: input.source_product_id,
    stockSignal: input.stock_signal,
    shippingFacts: input.shipping_facts,
    publishBlockers: [],
  }),
}));

vi.mock("@/lib/import-draft.server", () => ({ persistImportDraft: state.persist }));

vi.mock("@/lib/slug", () => ({ uniqueSlugFrom: vi.fn(async () => "match-jersey") }));

import importProductUrlAsDraftTool from "@/lib/mcp/tools/import-product-url-as-draft";
import importMarketplaceProductTool from "@/lib/mcp/tools/store-import-marketplace-product";
import retryImportTool from "@/lib/mcp/tools/store-retry-import";

type QueryPlan = {
  read?: { data: unknown; error: unknown };
  await?: { data?: unknown; count?: number | null; error: unknown };
  insert?: { data?: unknown; error: unknown };
};

function createQuery(
  plan: QueryPlan,
  table: string,
  insertCalls: Array<{ table: string; row: Record<string, unknown> }>,
) {
  const query: any = {
    select: vi.fn(() => query),
    eq: vi.fn(() => query),
    contains: vi.fn(() => query),
    order: vi.fn(() => query),
    limit: vi.fn(() => query),
    maybeSingle: vi.fn(async () => plan.read ?? { data: null, error: null }),
    insert: vi.fn((row: Record<string, unknown>) => {
      insertCalls.push({ table, row });
      const mutation: any = {
        select: vi.fn(() => mutation),
        single: vi.fn(
          async () =>
            plan.insert ?? {
              data: {
                id: "draft-1",
                slug: "match-jersey",
                title: "Match Jersey",
                status: "draft",
                is_active: false,
              },
              error: null,
            },
        ),
        eq: vi.fn(() => mutation),
        then: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
          Promise.resolve(plan.insert ?? { error: null }).then(resolve, reject),
      };
      return mutation;
    }),
    update: vi.fn(() => query),
    delete: vi.fn(() => query),
    then: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
      Promise.resolve(plan.await ?? { count: 0, error: null }).then(resolve, reject),
  };
  return query;
}

function createMockDb(plans: Record<string, QueryPlan[]> = {}) {
  const insertCalls: Array<{ table: string; row: Record<string, unknown> }> = [];
  const from = vi.fn((table: string) =>
    createQuery(plans[table]?.shift() ?? {}, table, insertCalls),
  );
  return { from, insertCalls };
}

const url = "https://supplier.example/match-jersey";
const requestId = "11111111-1111-4111-8111-111111111111";

const extracted = {
  title: "Match Jersey",
  description: "A jersey for match day.",
  images: [],
  price_cents: 4000,
  currency: "MYR",
  provider: "direct_html",
  brand: null,
  product_type: null,
  gtin: null,
  mpn: null,
  attempts: 1,
  degraded: false,
  message: null,
  recovery: [],
  canonical: {
    source_provider: "direct_html",
    images: [],
    variants: [],
    supplier_price_cents: 4000,
    currency: "MYR",
    source_product_id: null,
    stock_signal: null,
    shipping_facts: null,
    confidence: 0.8,
    extractor: "direct_html",
    warnings: [],
    gtin: null,
    mpn: null,
  },
};

const context = {
  isAuthenticated: () => true,
  getToken: () => "admin-token",
  getUserId: () => "admin-user",
} as any;

const productsInserted = () =>
  (state.db?.insertCalls ?? []).filter((c) => c.table === "products").map((c) => c.row);

beforeEach(() => {
  vi.clearAllMocks();
  state.db = createMockDb({
    store_audit_log: [{ await: { error: null } }],
    products: [{ await: { count: 0, error: null } }],
  });
  state.extract.mockResolvedValue(extracted);
  state.importStatus.mockResolvedValue({ ok: true, value: { found: false } });
  state.persist.mockResolvedValue({ id: "draft-1", slug: "match-jersey", title: "Match Jersey" });
});

describe("store_import_marketplace_product — preview before write", () => {
  it("writes nothing on the first call and asks for confirmation", async () => {
    const result = await importMarketplaceProductTool.handler(
      { url, preferred_extractor: null, request_id: requestId, confirm: false },
      context,
    );

    expect(productsInserted()).toEqual([]);
    const preview = (result as any).structuredContent.product_import_preview;
    expect(preview.confirmation_required).toBe(true);
    expect(preview.preview.extracted.title).toBe("Match Jersey");
    expect(preview.preview.draft_write.will_publish).toBe(false);
    expect(preview.next_action).toMatch(/confirm=true/i);
  });

  it("creates an inactive draft only on confirm", async () => {
    const result = await importMarketplaceProductTool.handler(
      { url, preferred_extractor: null, request_id: requestId, confirm: true },
      context,
    );

    expect(state.persist).toHaveBeenCalledTimes(1);
    expect((result as any).structuredContent.published).toBe(false);
  });

  it("reports the preserved draft when its variants could not be saved", async () => {
    const failure = new Error("internal variant failure");
    failure.name = "ImportDraftVariantsUnconfirmedError";
    state.persist.mockRejectedValue(failure);
    const result = await importMarketplaceProductTool.handler(
      { url, preferred_extractor: null, request_id: requestId, confirm: true }, context,
    );
    expect((result as any).isError).toBe(true);
    expect((result as any).structuredContent.error.code).toBe("draft_variants_unconfirmed");
    expect((result as any).structuredContent.error.message).toContain(requestId);
    expect(JSON.stringify(result)).not.toContain("internal variant failure");
  });

  it("re-reads actual persisted lifecycle on concurrent duplicate recovery instead of returning new extraction",async()=>{
    state.importStatus.mockResolvedValueOnce({ok:true,value:{found:false}}).mockResolvedValueOnce({ok:true,value:{
      found:true,request_id:requestId,draft_id:requestId,draft_slug:"draft",status:"published",active:true,published:true,
      extraction:{source_url:"PRIVATE_URL",provider:"generic",publish_blockers:[]},publish_blockers:[],replay_matches:true,variant_save_confirmed:true,
    }});
    state.persist.mockResolvedValueOnce({id:requestId,slug:"draft",title:"Existing",recovered:true});
    const r=await importMarketplaceProductTool.handler({url,preferred_extractor:null,request_id:requestId,confirm:true},context) as any;
    expect(r.structuredContent).toMatchObject({found:true,status:"published",published:true,idempotent_replay:true,publication_verified:false});
    expect(JSON.stringify(r)).not.toContain("PRIVATE_URL");
    expect(state.importStatus).toHaveBeenCalledTimes(2);
    expect(state.persist).toHaveBeenCalledTimes(1);
    expect(productsInserted()).toEqual([]);
  });
  it("returns the existing draft instead of a second product on replay", async () => {
    state.importStatus.mockResolvedValue({
      ok: true,
      value: { found: true, request_id:requestId,draft_id:requestId,draft_slug:"draft",status:"draft",active:false,published:false,extraction:null,publish_blockers:[],replay_matches:true,variant_save_confirmed:true },
    });

    const result = await importMarketplaceProductTool.handler(
      { url, preferred_extractor: null, request_id: requestId, confirm: false },
      context,
    );

    expect(state.persist).not.toHaveBeenCalled();
    expect((result as any).structuredContent.idempotent_replay).toBe(true);
  });
});

describe("store_retry_import — same protocol, not a bypass", () => {
  it("previews instead of writing when confirm is absent", async () => {
    const result = await retryImportTool.handler(
      {
        url,
        original_request_id: null,
        retry_request_id: requestId,
        preferred_extractor: null,
        confirm: false,
      },
      context,
    );

    expect(productsInserted()).toEqual([]);
    expect(state.persist).not.toHaveBeenCalled();
    expect((result as any).structuredContent.product_import_preview).toBeTruthy();
  });

  it("writes once confirm is passed through", async () => {
    await retryImportTool.handler(
      {
        url,
        original_request_id: null,
        retry_request_id: requestId,
        preferred_extractor: null,
        confirm: true,
      },
      context,
    );

    expect(state.persist).toHaveBeenCalledTimes(1);
  });
});

describe("parity across every import entry point", () => {
  const cases = [
    ["import_product_url_as_draft", importProductUrlAsDraftTool] as const,
    ["store_import_marketplace_product", importMarketplaceProductTool] as const,
    ["store_retry_import", retryImportTool] as const,
  ];

  it.each(cases)("%s never publishes and never sets an active flag", async (name, tool) => {
    const input =
      name === "import_product_url_as_draft"
        ? {
            source_url: url,
            image_rights: "unknown" as const,
            attach_source_images: false,
            apply_ilwir_frame: true,
            confirm: true,
            trace_id: null,
          }
        : name === "store_import_marketplace_product"
          ? { url, preferred_extractor: null, request_id: requestId, confirm: true }
          : {
              url,
              original_request_id: null,
              retry_request_id: requestId,
              preferred_extractor: null,
              confirm: true,
            };

    const result = await (tool.handler as any)(input, context);
    const text = JSON.stringify((result as any).structuredContent ?? {});

    // The strongest statement available without a live database: the tool
    // never *claims* a publish, and no written product row is active.
    expect(text).toContain('"published":false');
    for (const row of productsInserted()) {
      expect(row.is_active).toBe(false);
      expect(row.status).toBe("draft");
      expect("catalog_visible" in row ? row.catalog_visible : false).toBe(false);
    }
  });
});
