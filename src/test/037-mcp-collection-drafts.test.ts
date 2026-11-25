import { beforeEach, describe, expect, it, vi } from "vitest";
import tool from "@/lib/mcp/tools/store-collection-drafts";

const state = vi.hoisted(() => ({
  role: { ok: true, role: "store_manager", userId: "actor-1" } as any,
  collections: [] as any[],
  writeCalls: [] as any[],
  tokenValid: true,
  redemptionOk: true,
  audit: { data: { id: "audit-r1", action: "store.collection_update", created_at: "2026-11-23T13:00:00Z" }, error: null } as any,
  queriedTable: "",
}));
vi.mock("@/lib/mcp/tools/_staff", () => ({
  STORE_ROLES: ["admin", "super_admin", "store_manager"],
  requireStaff: vi.fn(async () => state.role),
  guardStaffError: (g: any) => ({ isError: true, structuredContent: { error: { code: g.code } } }),
}));
vi.mock("@/lib/mcp/tools/_admin", () => ({
  jsonResult: (payload: any, key: string) => ({ structuredContent: { [key]: payload } }),
  errorResult: (message: string, code: string) => ({ isError: true, structuredContent: { error: { code, message } } }),
  supabaseServiceRole: () => ({
    from: (table: string) => {
      state.queriedTable = table;
      const query: any = {};
      for (const method of ["select", "eq", "order", "limit"]) query[method] = () => query;
      query.maybeSingle = async () => state.audit;
      return query;
    },
  }),
}));
vi.mock("@/lib/mcp/tools/_confirm-token", () => ({
  fingerprintConfirmState: (v: any) => JSON.stringify(v),
  issueConfirmToken: () => "v2.signed.preview",
  verifyConfirmToken: () => state.tokenValid ? { ok: true, nonce: "nonce" } : { ok: false, code: "confirm_token_stale" },
  redeemConfirmTokens: async () => state.redemptionOk ? { ok: true } : { ok: false, code: "confirm_token_used" },
}));
vi.mock("@/lib/store-admin.functions", () => ({
  listCollections: async () => state.collections,
  upsertCollection: async ({ data }: { data: Record<string, any> }) => {
    state.writeCalls.push(data);
    return { ...data, id: "c0fe4ca1-0bed-46a3-a501-b31d2ef93710", updated_at: "2026-11-23T13:00:00Z" };
  },
}));

const draft = { slug: "qa-collection-20261123", title: "[QA] Authorized collection", sort: 2 };

beforeEach(() => {
  state.role = { ok: true, role: "store_manager", userId: "actor-1" };
  state.collections = [];
  state.writeCalls = [];
  state.tokenValid = true;
  state.redemptionOk = true;
  state.audit = { data: { id: "audit-r1", action: "store.collection_update", created_at: "2026-11-23T13:00:00Z" }, error: null };
  state.queriedTable = "";
});

describe("Spec037 safe collection MCP adapter", () => {
  it("rejects an unauthorised actor before calling the admin source service", async () => {
    state.role = { ok: false, code: "forbidden" };
    const result = await (tool as any).handler({ action: "list", limit: 20, offset: 0 }, {});
    expect(result.structuredContent.error.code).toBe("forbidden");
    expect(state.writeCalls).toHaveLength(0);
  });
  it("accepts source-authority bounded collection reads but hides raw owner data", async () => {
    state.collections = [
      { id: "a", slug: "a", title: "A", status: "draft", sort: 1, created_by: "PRIVATE_ID", metadata: { secret: "DONT_LEAK" } },
      { id: "b", slug: "b", title: "B", status: "published", sort: 2 },
    ];
    const result = await (tool as any).handler({ action: "list", limit: 1, offset: 0 }, {});
    const out = result.structuredContent.collection_drafts;
    expect(out.collections).toHaveLength(1);
    expect(out.next_offset).toBe(1);
    expect(tool.outputSchema?.collection_drafts.safeParse(out).success).toBe(true);
    expect(JSON.stringify(out)).not.toContain("DONT_LEAK");
    expect(JSON.stringify(out)).not.toContain("PRIVATE_ID");
  });
  it("previews a forced nonpublished draft without a backend write", async () => {
    const result = await (tool as any).handler({ action: "preview_create", draft, limit: 20, offset: 0 }, {});
    const out = result.structuredContent.collection_drafts;
    expect(out.preview.status).toBe("draft");
    expect(out.preview.publish_at).toBeNull();
    expect(out.preview.hero_url).toBeNull();
    expect(out.confirm_token).toBe("v2.signed.preview");
    expect(tool.outputSchema?.collection_drafts.safeParse(out).success).toBe(true);
    expect(state.writeCalls).toHaveLength(0);
  });
  it("rejects a stale preview token and cannot call collection upsert", async () => {
    state.tokenValid = false;
    const result = await (tool as any).handler({
      action: "create_private_draft", draft, confirm_token: "v2.signed.preview",
    }, {});
    expect(result.structuredContent.error.code).toBe("confirm_token_stale");
    expect(state.writeCalls).toHaveLength(0);
  });
  it("rejects a replayed token and cannot call the backend", async () => {
    state.redemptionOk = false;
    const result = await (tool as any).handler({
      action: "create_private_draft", draft, confirm_token: "v2.signed.preview",
    }, {});
    expect(result.structuredContent.error.code).toBe("confirm_token_used");
    expect(state.writeCalls).toHaveLength(0);
  });
  it("never overwrites an existing collection or silently publishes", async () => {
    state.collections = [{
      id: "existing", slug: draft.slug, title: draft.title,
      created_by: "other-actor", status: "published",
    }];
    const result = await (tool as any).handler({
      action: "create_private_draft", draft, confirm_token: "v2.signed.preview",
    }, {});
    expect(result.structuredContent.error.code).toBe("slug_conflict");
    expect(state.writeCalls).toHaveLength(0);
  });
  it("persists only a private draft through the existing admin service and reports verified audit", async () => {
    const result = await (tool as any).handler({
      action: "create_private_draft", draft, confirm_token: "v2.signed.preview",
    }, {});
    expect(state.writeCalls).toHaveLength(1);
    expect(state.writeCalls[0]).toMatchObject({ slug: draft.slug, title: draft.title, status: "draft", publish_at: null, hero_url: null });
    expect(state.queriedTable).toBe("admin_audit_log");
    const out = result.structuredContent.collection_drafts;
    expect(out.created).toBe(true);
    expect(out.audit.verified).toBe(true);
    expect(out.collection.status).toBe("draft");
    expect(tool.outputSchema?.collection_drafts.safeParse(out).success).toBe(true);
  });
  it("does not call an altered private collection a matching replay",async()=>{
    state.collections=[{id:"existing",slug:draft.slug,title:draft.title,created_by:"actor-1",status:"draft",sort:3}];
    const r=await (tool as any).handler({action:"create_private_draft",draft,confirm_token:"v2.signed.preview"},{});
    expect(r.structuredContent.error.code).toBe("slug_conflict");expect(state.writeCalls).toHaveLength(0);
    state.collections=[{id:"existing",...draft,created_by:"actor-1",status:"draft",hero_url:"https://example.invalid/changed"}];
    const changed=await (tool as any).handler({action:"create_private_draft",draft},{});
    expect(changed.structuredContent.error.code).toBe("slug_conflict");
  });
  it("returns only the exact matching existing draft without write",async()=>{
    state.collections=[{id:"existing",...draft,created_by:"actor-1",status:"draft",subtitle:null}];
    const r=await (tool as any).handler({action:"create_private_draft",draft},{});
    expect(r.structuredContent.collection_drafts).toMatchObject({created:false,existing:true});
    expect(tool.outputSchema?.collection_drafts.safeParse(r.structuredContent.collection_drafts).success).toBe(true);
    expect(state.writeCalls).toHaveLength(0);
  });
  it("fails honestly if the backend audit cannot be read after the write", async () => {
    state.audit = { data: null, error: { code: "42501" } };
    const result = await (tool as any).handler({
      action: "create_private_draft", draft, confirm_token: "v2.signed.preview",
    }, {});
    expect(state.writeCalls).toHaveLength(1);
    expect(result.structuredContent.collection_drafts.audit).toMatchObject({ verified: false, reason: "audit_read_failed" });
  });
  it("uses a strict input schema, rejecting unknown fields and unsafe slugs", () => {
    const schema = (tool as any).inputSchema.draft;
    expect(schema.safeParse({ ...draft, status: "published" }).success).toBe(false);
    expect(schema.safeParse({ ...draft, slug: "http://evil.example/" }).success).toBe(false);
  });
});
