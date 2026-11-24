import { beforeEach, describe, expect, it, vi } from "vitest";
import productReceipts from "@/lib/mcp/tools/store-remote-product-receipts";
import importFailures from "@/lib/mcp/tools/store-remote-import-failures";
import { encodeAuditPageCursor, decodeAuditPageCursor, auditPageFilter } from "@/lib/mcp/tools/_audit-page-cursor";

const state = vi.hoisted(() => ({
  role: { ok: true, role: "store_manager", userId: "actor-current" } as any,
  table: "",
  calls: [] as Array<{ method: string; args: unknown[] }>,
  result: { data: [] as any[], error: null as any },
  query: null as any,
}));

vi.mock("@/lib/mcp/tools/_staff", () => ({
  STORE_ROLES: ["admin", "super_admin", "store_manager"],
  requireStaff: vi.fn(async () => state.role),
  guardStaffError: (g: any) => ({ isError: true, structuredContent: { error: { code: g.code } } }),
}));

vi.mock("@/lib/mcp/tools/_admin", () => ({
  supabaseServiceRole: () => ({
    from: (table: string) => { state.table = table; return state.query; },
  }),
  jsonResult: (payload: any, key: string) => ({
    structuredContent: { [key]: payload },
    content: [{ type: "text", text: JSON.stringify(payload) }],
  }),
  errorResult: (message: string, code: string) => ({
    isError: true, structuredContent: { error: { code, message } },
  }),
}));

function makeQuery() {
  const q: any = {};
  for (const method of ["select", "eq", "gte", "in", "order", "limit", "lt", "or"]) {
    q[method] = (...args: unknown[]) => {
      state.calls.push({ method, args });
      return q;
    };
  }
  q.then = (resolve: (v: unknown) => unknown) => Promise.resolve(state.result).then(resolve);
  return q;
}

beforeEach(() => {
  state.role = { ok: true, role: "store_manager", userId: "actor-current" };
  state.table = "";
  state.calls = [];
  state.result = { data: [], error: null };
  state.query = makeQuery();
});

const product_id = "b39cfe1b-d2b8-4ff4-96ea-13cf7891a630";
const row = {
  id: "84091a15-d2af-4db1-aa0c-7d11b85f7161",
  actor: "actor-current",
  action: "insert",
  entity: "products",
  entity_id: product_id,
  created_at: "2026-11-23T12:01:16Z",
  idempotency_key: null,
  before: null,
  after: {
    id: product_id, status: "draft", is_active: false, catalog_visible: false,
    title: "[QA] test", price_cents: 0, version_id: null,
    metadata: { access_token: "DONT_LEAK", private_note: "DONT_LEAK" },
    email: "private@example.invalid",
  },
};

describe("Spec037 remote merchant product receipt audit", () => {
  it("enforces the current actor/product filter, returns only allowlisted fields", async () => {
    state.result.data = [row];
    const result = await (productReceipts as any).handler({ product_id:product_id.toUpperCase(), limit: 10 }, {});
    expect(state.table).toBe("store_audit_log");
    expect(state.calls).toContainEqual({ method: "eq", args: ["actor", "actor-current"] });
    expect(state.calls).toContainEqual({ method: "eq", args: ["entity", "products"] });
    expect(state.calls).toContainEqual({ method: "eq", args: ["entity_id", product_id] });
    expect(state.calls).toContainEqual({ method: "limit", args: [11] });
    const payload = result.structuredContent.product_receipts;
    expect(payload.receipts[0]).toMatchObject({
      receipt_id: row.id, product_id, has_idempotency_key: false,
      after: { status: "draft", is_active: false, catalog_visible: false },
    });
    expect(JSON.stringify(result)).not.toContain("DONT_LEAK");
    expect(JSON.stringify(result)).not.toContain("private@example.invalid");
    expect(productReceipts.outputSchema?.product_receipts.safeParse(payload).success).toBe(true);
  });
  it("rejects a nested secret in an allowlisted audit field without exposing it",async()=>{
    state.result.data=[{...row,after:{title:{secret:"NESTED_PRIVATE"}}}];
    const r=await (productReceipts as any).handler({product_id,limit:10},{});
    expect(r.isError).toBe(true);expect(JSON.stringify(r)).not.toContain("NESTED_PRIVATE");
  });
  it("rejects an unexpected actor or product in the backend result",async()=>{
    for(const corrupt of [{...row,actor:"other-actor"},{...row,entity_id:"other-product"}]){
      state.result.data=[corrupt];
      const r=await (productReceipts as any).handler({product_id,limit:10},{});
      expect(r.structuredContent.error.code).toBe("backend_contract_error");
    }
  });
  it("fails closed on missing staff role before database access", async () => {
    state.role = { ok: false, code: "forbidden", error: "No access" };
    const result = await (productReceipts as any).handler({ product_id:product_id.toUpperCase(), limit: 10 }, {});
    expect(result.structuredContent.error.code).toBe("forbidden");
    expect(state.table).toBe("");
  });
  it("supports pagination without emitting raw ledger data", async () => {
    state.result.data = [row, { ...row, id: "84091a15-d2af-4db1-aa0c-7d11b85f7160", created_at: "2026-11-23T12:00:15Z" }];
    const result = await (productReceipts as any).handler({ product_id, limit: 1 }, {});
    expect(result.structuredContent.product_receipts.has_more).toBe(true);
    expect(result.structuredContent.product_receipts.next_before).toBe(encodeAuditPageCursor(row));
  });
  it("follows microsecond timestamp+id ties without skipping audit rows or switching actor", async () => {
    const firstRow = { ...row, created_at: "2026-11-23T12:01:16.123456Z" };
    const tie = { ...firstRow, id: "84091a15-d2af-4db1-aa0c-7d11b85f7160" };
    state.result.data = [firstRow, tie];
    const first = await (productReceipts as any).handler({ product_id, limit: 1 }, {});
    const cursor = first.structuredContent.product_receipts.next_before as string;
    expect(decodeAuditPageCursor(cursor)).toEqual({ at: "2026-11-23T12:01:16.123456Z", id: row.id });
    expect(auditPageFilter(decodeAuditPageCursor(cursor)!)).toContain("created_at.lt.2026-11-23T12:01:16.123456Z");
    state.calls = [];
    await (productReceipts as any).handler({ product_id, limit: 1, before: cursor }, {});
    expect(state.calls).toContainEqual({ method: "or", args: [auditPageFilter(decodeAuditPageCursor(cursor)!)] });
    expect(state.calls).toContainEqual({ method: "eq", args: ["actor", "actor-current"] });
  });
  it("roundtrips full 6-digit PostgreSQL timestamps with explicit UTC offsets", () => {
    for (const at of ["2026-11-23T12:01:16.123456Z", "2026-11-23T12:01:16.123456+00:00"]) {
      const token = encodeAuditPageCursor({ created_at: at, id: row.id });
      expect(decodeAuditPageCursor(token)).toEqual({ at, id: row.id });
      expect(auditPageFilter(decodeAuditPageCursor(token)!)).toContain(`created_at.eq.${at}`);
    }
    for (const badAt of ["2026-02-30T12:01:16.123456Z", "2026-11-23T12:01:16.123456Z,or=(true)", "2026-11-23T12:01:16.1234567Z"]) {
      const crafted = Buffer.from(JSON.stringify({ v: 1, at: badAt, id: row.id })).toString("base64url");
      expect(decodeAuditPageCursor(crafted)).toBeNull();
    }
  });
  it("refuses invalid or timestamp-only legacy cursors before any database access", async () => {
    for (const invalid of ["2026-11-23T12:01:16Z", "malicious,or=(true)", "AQ"]) {
      state.table = "";
      const result = await (productReceipts as any).handler({ product_id, limit: 5, before: invalid }, {});
      expect(result.structuredContent.error.code).toBe("invalid_cursor");
      expect(state.table).toBe("");
    }
  });
  it("returns an error instead of a partial audit after a database failure", async () => {
    state.result.error = { code: "42501", message: "secret SQL details" };
    const result = await (productReceipts as any).handler({ product_id, limit: 5 }, {});
    expect(result.isError).toBe(true);
    expect(JSON.stringify(result)).not.toContain("secret SQL details");
  });
});

describe("Spec037 bounded failed-import telemetry", () => {
  it("restricts staff by actor and returns sanitized provider-independent errors", async () => {
    state.result.data = [{
      id: "call-1", tool: "store_retry_import", created_at: "2026-11-23T12:00:00Z",
      error_code: "query_secret_QA", duration_ms: 50, error_message: "PRIVATE_URL",
    }];
    const result = await (importFailures as any).handler({ days: 7, limit: 20, scope: "own" }, {});
    expect(state.table).toBe("mcp_tool_calls");
    expect(state.calls).toContainEqual({ method: "eq", args: ["user_id", "actor-current"] });
    expect(state.calls).toContainEqual({ method: "eq", args: ["ok", false] });
    expect(state.calls).toContainEqual({ method: "limit", args: [21] });
    expect(result.structuredContent.import_failures.failures[0].error_code).toBe("unclassified_error");
    expect(importFailures.outputSchema?.import_failures.safeParse(result.structuredContent.import_failures).success).toBe(true);
    expect(JSON.stringify(result)).not.toContain("PRIVATE_URL");
  });
  it("rejects nonadmin attempts to read all staff telemetry", async () => {
    const result = await (importFailures as any).handler({ days: 7, limit: 10, scope: "all_staff" }, {});
    expect(result.structuredContent.error.code).toBe("forbidden");
    expect(state.table).toBe("");
  });
  it("uses a stable compound cursor for import failures and never widens staff scope", async () => {
    const firstRow = { id: "84091a15-d2af-4db1-aa0c-7d11b85f7161", tool: "store_retry_import", created_at: "2026-11-23T12:01:16Z", error_code: "timeout", duration_ms: 50 };
    state.result.data = [firstRow, { ...firstRow, id: "84091a15-d2af-4db1-aa0c-7d11b85f7160" }];
    const first = await (importFailures as any).handler({ days: 7, limit: 1, scope: "own" }, {});
    const cursor = first.structuredContent.import_failures.next_before as string;
    expect(decodeAuditPageCursor(cursor)?.id).toBe(firstRow.id);
    state.calls = [];
    await (importFailures as any).handler({ days: 7, limit: 1, scope: "own", before: cursor }, {});
    expect(state.calls).toContainEqual({ method: "or", args: [auditPageFilter(decodeAuditPageCursor(cursor)!)] });
    expect(state.calls).toContainEqual({ method: "eq", args: ["user_id", "actor-current"] });
  });
  it("allows admin to inspect bounded all-staff codes, without raw payloads", async () => {
    state.role = { ok: true, role: "admin", userId: "admin-a" };
    state.result.data = [{
      id: "call-1", tool: "store_import_marketplace_product",
      created_at: "2026-11-23T12:00:00Z", error_code: "http://secret.example", duration_ms: 40,
    }];
    const result = await (importFailures as any).handler({ days: 2, limit: 5, scope: "all_staff" }, {});
    expect(state.calls.some((c) => c.method === "eq" && c.args[0] === "user_id")).toBe(false);
    expect(result.structuredContent.import_failures.failures[0].error_code).toBe("unclassified_error");
    expect(importFailures.outputSchema?.import_failures.safeParse(result.structuredContent.import_failures).success).toBe(true);
    expect(JSON.stringify(result)).not.toContain("secret.example");
  });
});
