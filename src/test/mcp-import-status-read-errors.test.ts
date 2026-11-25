import { beforeEach, describe, expect, it, vi } from "vitest";
import { importStatusFor } from "@/lib/mcp/import-status.server";
import {hashImportSource} from "@/lib/import-receipt";
import {z} from "zod";
const receipt=async(actor="admin-user",source="https://example.com/product")=>({version:1,actor_id:actor,payload_hash:"a".repeat(64),source_url_hash:await hashImportSource(source)});

const adminMocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  guardError: vi.fn((guard: { code: string; error: string }) => ({
    content: [{ type: "text" as const, text: `[${guard.code}] ${guard.error}` }],
    structuredContent: { error: { code: guard.code, message: guard.error } },
    isError: true,
  })),
  supabaseServiceRole: vi.fn(),
  jsonResult: vi.fn((payload: unknown) => ({
    content: [{ type: "text" as const, text: JSON.stringify(payload) }],
    structuredContent: payload,
  })),
  errorResult: vi.fn((message: string, code: string) => ({
    content: [{ type: "text" as const, text: `[${code}] ${message}` }],
    structuredContent: { error: { code, message } },
    isError: true,
  })),
}));

const previewMocks = vi.hoisted(() => ({
  extractProductImportPreview: vi.fn(),
}));

const normalizeMocks = vi.hoisted(() => ({
  normalizeImportedProduct: vi.fn(),
}));

const persistMocks = vi.hoisted(() => ({
  persistImportDraft: vi.fn(),
  verifyImportDraftVariants: vi.fn(),
}));

vi.mock("@/lib/mcp/tools/_admin", () => adminMocks);
vi.mock("@/lib/product-import.functions", () => previewMocks);
vi.mock("@/lib/product-import-normalize", () => normalizeMocks);
vi.mock("@/lib/import-draft.server", () => persistMocks);

const requestId = "00000000-0000-0000-0000-000000000001";
const ctx = {
  isAuthenticated: () => true,
  getToken: () => "test-token",
  getUserId: () => "admin-user",
} as any;

function fakeSupabase(result: { data: unknown; error: unknown }) {
  const query = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue(result),
  };
  return { from: vi.fn().mockReturnValue(query) } as any;
}

describe("MCP import status read contract", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    adminMocks.requireAdmin.mockResolvedValue({ ok: true, userId: "admin-user" });
  });

  it("refuses all import-status tools before constructing the service-role client", async () => {
    adminMocks.requireAdmin.mockResolvedValue({
      ok: false,
      code: "forbidden",
      error: "Admin access required.",
    });
    const statusTool = (await import("@/lib/mcp/tools/store-get-import-status")).default;
    const importTool = (await import("@/lib/mcp/tools/store-import-marketplace-product")).default;
    const retryTool = (await import("@/lib/mcp/tools/store-retry-import")).default;

    const responses = await Promise.all([
      (statusTool as any).handler({ request_id: requestId }, ctx),
      (importTool as any).handler(
        {
          url: "https://example.com/product",
          preferred_extractor: null,
          request_id: requestId,
          confirm: true,
        },
        ctx,
      ),
      (retryTool as any).handler(
        {
          url: "https://example.com/product",
          original_request_id: requestId,
          retry_request_id: "00000000-0000-0000-0000-000000000002",
          preferred_extractor: "apify_actor",
          confirm: true,
        },
        ctx,
      ),
    ]);

    expect(responses.map((response: any) => response.structuredContent?.error?.code)).toEqual([
      "forbidden",
      "forbidden",
      "forbidden",
    ]);
    expect(adminMocks.requireAdmin).toHaveBeenCalledTimes(3);
    expect(adminMocks.guardError).toHaveBeenCalledTimes(3);
    expect(adminMocks.supabaseServiceRole).not.toHaveBeenCalled();
    expect(previewMocks.extractProductImportPreview).not.toHaveBeenCalled();
    expect(persistMocks.persistImportDraft).not.toHaveBeenCalled();
  });

  it("healthy row is a successful found result, not a read failure", async () => {
    const result = await importStatusFor(
      fakeSupabase({
        data: {
          id: requestId,
          slug: "draft-product",
          status: "draft",
          is_active: false,
          metadata: { import: { publish_blockers: ["supplier_price"] } },
        },
        error: null,
      }),
      requestId,
    );

    expect(result).toEqual({
      ok: true,
      value: expect.objectContaining({
        found: true,
        request_id: requestId,
        draft_id: requestId,
      }),
    });
  });

  it("a true absence is a successful not_found result, not a read failure", async () => {
    const result = await importStatusFor(fakeSupabase({ data: null, error: null }), requestId);

    expect(result).toEqual({
      ok: true,
      value: expect.objectContaining({
        found: false,
        status: "not_found",
        request_id: requestId,
      }),
    });
  });

  it.each(["archived","scheduled","published","draft","unexpected"])("returns a truthful typed lifecycle for %s",async status=>{
    adminMocks.supabaseServiceRole.mockReturnValue(fakeSupabase({data:{id:requestId,slug:"draft-product",status,is_active:true,metadata:{import:{source_url:"https://example.invalid/?secret=PRIVATE_URL",provider:"shopee",publish_blockers:["PRIVATE_BLOCKER"]}}},error:null}));
    const tool=(await import("@/lib/mcp/tools/store-get-import-status")).default;
    const result=await tool.handler({request_id:requestId},ctx) as any;
    expect(result.isError).not.toBe(true);
    expect(z.object(tool.outputSchema!).strict().safeParse(result.structuredContent).success).toBe(true);
    expect(result.structuredContent).toMatchObject({found:true,status:status==="unexpected"?"unknown":status,published:status==="published",active:true,import_metadata_present:true,publication_verified:false,publish_blockers:["other_review_required"]});
    expect(JSON.stringify(result)).not.toContain("PRIVATE_");
  });
  it.each([["2026-11-24T14:00:00.123456Z","2026-11-24T14:00:00.123456Z"],["2026-02-30T00:00:00Z",null]])("validates timestamp through the actual read handler",async(fetched_at,expected)=>{
    adminMocks.supabaseServiceRole.mockReturnValue(fakeSupabase({data:{id:requestId,slug:"draft",status:"draft",is_active:false,metadata:{import:{fetched_at}}},error:null}));
    const tool=(await import("@/lib/mcp/tools/store-get-import-status")).default;
    const r=await tool.handler({request_id:requestId},ctx) as any;
    expect(z.object(tool.outputSchema!).strict().safeParse(r.structuredContent).success).toBe(true);
    expect(r.structuredContent.extraction.fetched_at).toBe(expected);
  });
  it("refuses an inconsistent backend row ID",async()=>{
    adminMocks.supabaseServiceRole.mockReturnValue(fakeSupabase({data:{id:"11111111-1111-4111-8111-111111111111",slug:"other",status:"draft",is_active:false,metadata:null},error:null}));
    const tool=(await import("@/lib/mcp/tools/store-get-import-status")).default;
    expect((await tool.handler({request_id:requestId},ctx) as any).structuredContent.error.code).toBe("backend_contract_error");
  });
  it("checks actual variant state even for an empty import claim",async()=>{
    persistMocks.verifyImportDraftVariants.mockResolvedValue(false);
    const result=await importStatusFor(fakeSupabase({data:{id:requestId,slug:"draft",status:"draft",is_active:false,metadata:{import:{variant_claims:[]}}},error:null}),requestId);
    expect(result.ok&&result.value.variant_save_confirmed).toBe(false);
    expect(persistMocks.verifyImportDraftVariants).toHaveBeenCalledWith(expect.anything(),requestId,[]);
  });
  it("store_get_import_status exposes a classified, safe Supabase read failure", async () => {
    adminMocks.supabaseServiceRole.mockReturnValue(
      fakeSupabase({
        data: null,
        error: { code: "42501", message: "permission denied for relation products; secret=do-not-return" },
      }),
    );
    const tool = (await import("@/lib/mcp/tools/store-get-import-status")).default;

    const response: any = await (tool as any).handler({ request_id: requestId }, ctx);

    expect(response.isError).toBe(true);
    expect(response.structuredContent?.error).toEqual({
      code: "not_permitted",
      message: expect.any(String),
    });
    expect(response.structuredContent?.error.message).not.toContain("do-not-return");
    expect(JSON.stringify(response)).not.toMatch(/permission denied|relation products/i);
  });

  it.each([
    ["42501", "not_permitted"],
    ["22003", "invalid_input"],
    ["PGRST202", "backend_unavailable"],
    ["23505", "conflict"],
  ])("retains and safely classifies SQLSTATE %s", async (sqlstate, expectedCode) => {
    const result = await importStatusFor(
      fakeSupabase({
        data: null,
        error: { code: sqlstate, message: `${sqlstate}: raw database detail; secret=do-not-return` },
      }),
      requestId,
    );

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("Expected an import-status read failure.");
    expect(result.error.code).toBe(expectedCode);
    expect(result.error.sqlstate).toBe(sqlstate);
    expect(result.error.message).not.toContain("do-not-return");
    expect(result.error.message).not.toMatch(/raw database detail|SQLSTATE|secret=/i);
  });

  it("marketplace import stops before extraction and persistence on a status read error", async () => {
    adminMocks.supabaseServiceRole.mockReturnValue(
      fakeSupabase({ data: null, error: { message: "status query failed" } }),
    );
    const tool = (await import("@/lib/mcp/tools/store-import-marketplace-product")).default;

    const response: any = await (tool as any).handler(
      {
        url: "https://example.com/product",
        preferred_extractor: null,
        request_id: requestId,
      },
      ctx,
    );

    expect(response.isError).toBe(true);
    expect(response.structuredContent?.error?.code).toBe("read_failed");
    expect(JSON.stringify(response)).not.toContain("status query failed");
    expect(previewMocks.extractProductImportPreview).not.toHaveBeenCalled();
    expect(persistMocks.persistImportDraft).not.toHaveBeenCalled();
  });

  it("does not report replay success when requested draft variants are unconfirmed", async () => {
    persistMocks.verifyImportDraftVariants.mockResolvedValue(false);
    adminMocks.supabaseServiceRole.mockReturnValue(fakeSupabase({
      data: { id: requestId, slug: "draft-product", status: "draft", is_active: false,
        metadata: { import_request: await receipt(), import: { source_url: "https://example.com/product", variant_claims: [{ size: "M",color:null,sku:null,gtin:null,mpn:null }] } } }, error: null,
    }));
    const tool = (await import("@/lib/mcp/tools/store-import-marketplace-product")).default;
    const response: any = await (tool as any).handler({
      url: "https://example.com/product", preferred_extractor: null, request_id: requestId, confirm: true,
    }, ctx);
    expect(response.isError).toBe(true);
    expect(response.structuredContent.error.code).toBe("draft_variants_unconfirmed");
    expect(response.structuredContent.error.message).toContain(requestId);
    expect(previewMocks.extractProductImportPreview).not.toHaveBeenCalled();
  });

  it("allows an existing draft replay when its requested variants are confirmed", async () => {
    persistMocks.verifyImportDraftVariants.mockResolvedValue(true);
    adminMocks.supabaseServiceRole.mockReturnValue(fakeSupabase({
      data: { id: requestId, slug: "draft-product", status: "draft", is_active: false,
        metadata: { import_request: await receipt(), import: { source_url: "https://example.com/product", variant_claims: [{ size: "M",color:null,sku:null,gtin:null,mpn:null }] } } }, error: null,
    }));
    const tool = (await import("@/lib/mcp/tools/store-import-marketplace-product")).default;
    const response: any = await (tool as any).handler({
      url: "https://example.com/product", preferred_extractor: null, request_id: requestId, confirm: true,
    }, ctx);
    expect(response.isError).not.toBe(true);
    expect(response.structuredContent).toMatchObject({ found: true, idempotent_replay: true });
  });

  it.each([
    ["another actor", "other-admin", "https://example.com/product"],
    ["another source", "admin-user", "https://example.com/other"],
  ])("rejects an existing request bound to %s", async (_reason, actor, source) => {
    persistMocks.verifyImportDraftVariants.mockResolvedValue(true);
    adminMocks.supabaseServiceRole.mockReturnValue(fakeSupabase({
      data: { id: requestId, slug: "draft-product", status: "draft", is_active: false,
        metadata: { import_request: await receipt(actor,source), import: { source_url: source, variant_claims: [] } } }, error: null,
    }));
    const tool = (await import("@/lib/mcp/tools/store-import-marketplace-product")).default;
    const response: any = await (tool as any).handler({
      url: "https://example.com/product", preferred_extractor: null, request_id: requestId, confirm: true,
    }, ctx);
    expect(response.isError).toBe(true);
    expect(response.structuredContent.error.code).toBe("import_request_conflict");
  });

  it("reports legacy drafts with missing variant claims as unconfirmed", async () => {
    adminMocks.supabaseServiceRole.mockReturnValue(fakeSupabase({
      data: { id: requestId, slug: "draft-product", status: "draft", is_active: false,
        metadata: { import_request: await receipt(), import: { source_url: "https://example.com/product" } } }, error: null,
    }));
    const tool = (await import("@/lib/mcp/tools/store-import-marketplace-product")).default;
    const response: any = await (tool as any).handler({
      url: "https://example.com/product", preferred_extractor: null, request_id: requestId, confirm: true,
    }, ctx);
    expect(response.isError).toBe(true);
    expect(response.structuredContent.error.code).toBe("draft_variants_unconfirmed");
    expect(response.structuredContent.error.message).toContain(requestId);
  });

  it("does not report original retry success for a draft with unconfirmed variants", async () => {
    persistMocks.verifyImportDraftVariants.mockResolvedValue(false);
    adminMocks.supabaseServiceRole.mockReturnValue(fakeSupabase({
      data: { id: requestId, slug: "draft-product", status: "draft", is_active: false,
        metadata: { import_request: await receipt(), import: { source_url: "https://example.com/product", variant_claims: [{ size: "M",color:null,sku:null,gtin:null,mpn:null }] } } }, error: null,
    }));
    const tool = (await import("@/lib/mcp/tools/store-retry-import")).default;
    const response: any = await (tool as any).handler({
      url: "https://example.com/product", original_request_id: requestId,
      retry_request_id: "00000000-0000-0000-0000-000000000002", confirm: true,
    }, ctx);
    expect(response.isError).toBe(true);
    expect(response.structuredContent.error.code).toBe("draft_variants_unconfirmed");
    expect(response.structuredContent.error.message).toContain(requestId);
  });

  it("does not adopt incomplete receipts or trust edited source metadata",async()=>{
    const tool=(await import("@/lib/mcp/tools/store-import-marketplace-product")).default;
    const complete=await receipt();
    for(const [r,source,code] of [
      [{...complete,source_url_hash:undefined},"https://example.com/product","draft_import_unconfirmed"],
      [{...complete,payload_hash:undefined},"https://example.com/product","draft_import_unconfirmed"],
      [complete,"https://example.com/other","import_request_conflict"],
    ] as const){
      adminMocks.supabaseServiceRole.mockReturnValue(fakeSupabase({data:{id:requestId,slug:"draft",status:"draft",is_active:false,metadata:{import_request:r,import:{source_url:source,variant_claims:[]}}},error:null}));
      const result=await tool.handler({url:source,request_id:requestId,preferred_extractor:null,confirm:true},ctx) as any;
      expect(result.structuredContent.error.code).toBe(code);
    }
    expect(previewMocks.extractProductImportPreview).not.toHaveBeenCalled();
    expect(persistMocks.persistImportDraft).not.toHaveBeenCalled();
  });
  it("preserves legacy drafts with no request receipt as unverified", async () => {
    adminMocks.supabaseServiceRole.mockReturnValue(fakeSupabase({
      data: { id: requestId, slug: "draft-product", status: "draft", is_active: false,
        metadata: { import: { source_url: "https://example.com/product", variant_claims: [] } } }, error: null,
    }));
    const tool = (await import("@/lib/mcp/tools/store-import-marketplace-product")).default;
    const response: any = await (tool as any).handler({
      url: "https://example.com/product", preferred_extractor: null, request_id: requestId, confirm: true,
    }, ctx);
    expect(response.isError).toBe(true);
    expect(response.structuredContent.error.code).toBe("draft_import_unconfirmed");
    expect(response.structuredContent.error.message).toContain(requestId);
    expect(response.structuredContent.error.message).toMatch(/open.*draft/i);
  });

  it("retry import stops before the delegated importer on an original status read error", async () => {
    adminMocks.supabaseServiceRole.mockReturnValue(
      fakeSupabase({ data: null, error: { message: "original status query failed" } }),
    );
    const tool = (await import("@/lib/mcp/tools/store-retry-import")).default;

    const response: any = await (tool as any).handler(
      {
        url: "https://example.com/product",
        original_request_id: requestId,
        retry_request_id: "00000000-0000-0000-0000-000000000002",
        preferred_extractor: "apify_actor",
      },
      ctx,
    );

    expect(response.isError).toBe(true);
    expect(response.structuredContent?.error?.code).toBe("read_failed");
    expect(JSON.stringify(response)).not.toContain("original status query failed");
    expect(previewMocks.extractProductImportPreview).not.toHaveBeenCalled();
    expect(persistMocks.persistImportDraft).not.toHaveBeenCalled();
  });
});
