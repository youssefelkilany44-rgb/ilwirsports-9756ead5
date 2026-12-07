import { beforeEach, describe, expect, it, vi } from "vitest";
import tool from "@/lib/mcp/tools/store-manage-collections";

const state = vi.hoisted(() => ({
  role: { ok: true, role: "store_manager", userId: "actor-1" } as any,
  collections: [] as any[],
  products: [] as any[],
  upsertCalls: [] as any[],
  draftUpdates: [] as any[],
  auditInserts: [] as any[],
  tokenValid: true,
  redemptionOk: true,
  audit: {
    data: { id: "audit-m1", action: "store.collection_update", created_at: "2026-12-07T08:00:00Z" },
    error: null,
  } as any,
  upsertResult: null as any,
}));

vi.mock("@/lib/mcp/tools/_staff", () => ({
  STORE_ROLES: ["admin", "super_admin", "store_manager"],
  requireStaff: vi.fn(async () => state.role),
  guardStaffError: (g: any) => ({ isError: true, structuredContent: { error: { code: g.code } } }),
}));
vi.mock("@/lib/mcp/tools/_admin", () => ({
  jsonResult: (payload: any, key: string) => ({ structuredContent: { [key]: payload } }),
  errorResult: (message: string, code: string) => ({
    isError: true,
    structuredContent: { error: { code, message } },
  }),
  supabaseServiceRole: () => ({
    from: (table: string) => {
      const query: any = {};
      for (const method of ["select", "eq", "order", "limit"]) query[method] = () => query;
      query.in = (_col: string, ids: string[]) => {
        if (table === "products") {
          return Promise.resolve({
            data: state.products.filter((row) => ids.includes(row.id)),
            error: null,
          });
        }
        return Promise.resolve({ data: [], error: null });
      };
      query.insert = (row: any) => {
        if (table === "store_audit_log") state.auditInserts.push(row);
        return Promise.resolve({ data: row, error: null });
      };
      query.maybeSingle = async () => state.audit;
      return query;
    },
  }),
}));
vi.mock("@/lib/mcp/tools/_confirm-token", () => ({
  fingerprintConfirmState: (v: any) => JSON.stringify(v),
  issueConfirmToken: () => "v2.signed.manage",
  verifyConfirmToken: () =>
    state.tokenValid ? { ok: true, nonce: "n" } : { ok: false, code: "confirm_token_stale" },
  redeemConfirmTokens: async () =>
    state.redemptionOk ? { ok: true } : { ok: false, code: "confirm_token_used" },
}));
vi.mock("@/lib/store-admin.functions", () => ({
  listCollections: async () => state.collections,
  upsertCollection: async ({ data }: { data: Record<string, any> }) => {
    state.upsertCalls.push(data);
    return state.upsertResult ?? { ...data, updated_at: "2026-12-07T08:00:00Z" };
  },
}));
vi.mock("@/lib/store/product-authority.server", () => ({
  updateProductDraft: async (input: { id: string; collection_id: string | null }) => {
    state.draftUpdates.push(input);
    const source = state.products.find((row) => row.id === input.id);
    return { ...source, ...input };
  },
}));

const COLLECTION = {
  id: "c0fe4ca1-0bed-46a3-a501-b31d2ef93710",
  slug: "match-day",
  title: "Match Day",
  subtitle: null,
  hero_url: null,
  sort: 1,
  status: "published",
  publish_at: "2026-12-01T00:00:00Z",
};
const P1 = {
  id: "11111111-1111-4111-8111-111111111111",
  slug: "jersey",
  title: "Jersey",
  collection_id: null,
};
const P2 = {
  id: "22222222-2222-4222-8222-222222222222",
  slug: "boots",
  title: "Boots",
  collection_id: null,
};

beforeEach(() => {
  state.role = { ok: true, role: "store_manager", userId: "actor-1" };
  state.collections = [COLLECTION];
  state.products = [P1, P2];
  state.upsertCalls = [];
  state.draftUpdates = [];
  state.auditInserts = [];
  state.tokenValid = true;
  state.redemptionOk = true;
  state.audit = {
    data: { id: "audit-m1", action: "store.collection_update", created_at: "2026-12-07T08:00:00Z" },
    error: null,
  };
  state.upsertResult = null;
});

describe("store_manage_collections — guard and update", () => {
  it("rejects a non-staff actor before any backend call", async () => {
    state.role = { ok: false, code: "forbidden" };
    const result = await (tool as any).handler(
      { action: "preview_update", collection_id: COLLECTION.id, updates: { title: "New" } },
      {},
    );
    expect(result.structuredContent.error.code).toBe("forbidden");
    expect(state.upsertCalls).toHaveLength(0);
  });

  it("previews an update without writing", async () => {
    const result = await (tool as any).handler(
      {
        action: "preview_update",
        collection_id: COLLECTION.id,
        updates: { title: "New Title", sort: 5 },
      },
      {},
    );
    const out = result.structuredContent.manage_collections;
    expect(out.mutation).toBe(false);
    expect(out.confirm_token).toBe("v2.signed.manage");
    expect(out.preview).toMatchObject({
      title: "New Title",
      sort: 5,
      status: "published",
      publish_at: COLLECTION.publish_at,
    });
    expect(state.upsertCalls).toHaveLength(0);
  });

  it("rejects an update without a token, and with a stale token", async () => {
    const noToken = await (tool as any).handler(
      { action: "update", collection_id: COLLECTION.id, updates: { title: "New" } },
      {},
    );
    expect(noToken.structuredContent.error.code).toBe("confirm_token_required");
    state.tokenValid = false;
    const stale = await (tool as any).handler(
      {
        action: "update",
        collection_id: COLLECTION.id,
        updates: { title: "New" },
        confirm_token: "v2.signed.manage",
      },
      {},
    );
    expect(stale.structuredContent.error.code).toBe("confirm_token_stale");
    expect(state.upsertCalls).toHaveLength(0);
  });

  it("updates through the admin authority with status and publish_at unchanged", async () => {
    const result = await (tool as any).handler(
      {
        action: "update",
        collection_id: COLLECTION.id,
        updates: { title: "New Title" },
        confirm_token: "v2.signed.manage",
      },
      {},
    );
    expect(state.upsertCalls).toHaveLength(1);
    expect(state.upsertCalls[0]).toMatchObject({
      id: COLLECTION.id,
      slug: "match-day",
      title: "New Title",
      status: "published",
      publish_at: COLLECTION.publish_at,
    });
    const out = result.structuredContent.manage_collections;
    expect(out.updated).toBe(true);
    expect(out.audit.verified).toBe(true);
  });

  it("fails honestly if the write changed collection status", async () => {
    state.upsertResult = { ...COLLECTION, title: "New Title", status: "draft", publish_at: null };
    const result = await (tool as any).handler(
      {
        action: "update",
        collection_id: COLLECTION.id,
        updates: { title: "New Title" },
        confirm_token: "v2.signed.manage",
      },
      {},
    );
    expect(result.structuredContent.error.code).toBe("write_result_unverified");
  });

  it("returns not_found for an unknown collection", async () => {
    const result = await (tool as any).handler(
      {
        action: "preview_update",
        collection_id: "99999999-9999-4999-8999-999999999999",
        updates: { title: "New" },
      },
      {},
    );
    expect(result.structuredContent.error.code).toBe("not_found");
  });

  it("updates schema is strict and cannot smuggle status", () => {
    const schema = (tool as any).inputSchema.updates;
    expect(schema.safeParse({ title: "Ok" }).success).toBe(true);
    expect(schema.safeParse({ status: "published" }).success).toBe(false);
  });
});

describe("store_manage_collections — assign and unassign", () => {
  it("previews an assignment from and to per product without writing", async () => {
    const result = await (tool as any).handler(
      { action: "preview_assign", collection_id: COLLECTION.id, product_ids: [P1.id, P2.id] },
      {},
    );
    const out = result.structuredContent.manage_collections;
    expect(out.mutation).toBe(false);
    expect(out.preview.products).toHaveLength(2);
    expect(out.preview.products[0]).toMatchObject({
      from_collection_id: null,
      to_collection_id: COLLECTION.id,
    });
    expect(state.draftUpdates).toHaveLength(0);
  });

  it("refuses the whole call when any product is missing", async () => {
    const result = await (tool as any).handler(
      {
        action: "assign",
        collection_id: COLLECTION.id,
        product_ids: [P1.id, "99999999-9999-4999-8999-999999999999"],
        confirm_token: "v2.signed.manage",
      },
      {},
    );
    expect(result.structuredContent.error.code).toBe("not_found");
    expect(state.draftUpdates).toHaveLength(0);
  });

  it("assigns each product through the product authority and audits once at MCP level", async () => {
    const result = await (tool as any).handler(
      {
        action: "assign",
        collection_id: COLLECTION.id,
        product_ids: [P1.id, P2.id],
        confirm_token: "v2.signed.manage",
        trace_id: "qa-1",
      },
      {},
    );
    expect(state.draftUpdates).toHaveLength(2);
    for (const call of state.draftUpdates) expect(call.collection_id).toBe(COLLECTION.id);
    const out = result.structuredContent.manage_collections;
    expect(out.assigned).toBe(true);
    expect(out.count).toBe(2);
    expect(state.auditInserts).toHaveLength(1);
    expect(state.auditInserts[0]).toMatchObject({
      actor: "actor-1",
      action: "mcp.store_manage_collections.assign",
      entity: "products",
    });
    expect(state.auditInserts[0].after).toMatchObject({
      collection_id: COLLECTION.id,
      count: 2,
      trace_id: "qa-1",
    });
  });

  it("unassign clears collection_id to null", async () => {
    const result = await (tool as any).handler(
      {
        action: "unassign",
        product_ids: [P1.id],
        confirm_token: "v2.signed.manage",
      },
      {},
    );
    expect(state.draftUpdates).toEqual([{ id: P1.id, collection_id: null }]);
    expect(result.structuredContent.manage_collections.unassigned).toBe(true);
    expect(state.auditInserts[0].action).toBe("mcp.store_manage_collections.unassign");
  });

  it("a replayed token writes nothing", async () => {
    state.redemptionOk = false;
    const result = await (tool as any).handler(
      {
        action: "assign",
        collection_id: COLLECTION.id,
        product_ids: [P1.id],
        confirm_token: "v2.signed.manage",
      },
      {},
    );
    expect(result.structuredContent.error.code).toBe("confirm_token_used");
    expect(state.draftUpdates).toHaveLength(0);
  });

  it("assign requires a known collection", async () => {
    const result = await (tool as any).handler(
      {
        action: "preview_assign",
        collection_id: "99999999-9999-4999-8999-999999999999",
        product_ids: [P1.id],
      },
      {},
    );
    expect(result.structuredContent.error.code).toBe("not_found");
  });
});
