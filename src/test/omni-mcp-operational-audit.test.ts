// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ToolContext } from "@lovable.dev/mcp-js";
import { z } from "zod";
import tool from "@/lib/mcp/tools/store-get-audit-log";
import { operationalAuditPage } from "@/lib/store/operational-audit.server";
import { encodeAuditPageCursor } from "@/lib/mcp/tools/_audit-page-cursor";

const actor = "11111111-1111-4111-8111-111111111111";
const timestamp = "2026-11-24T14:00:00.123456Z";
const row = {
  id: "22222222-2222-4222-8222-222222222222",
  created_at: timestamp,
  action: "deploy",
  entity: "store_deployment",
};
const earlier = { ...row, id: "22222222-2222-4222-8222-222222222221" };
// Direct SDK handler calls use ShapeOutput, whose optional keys are explicit.
const window = {
  from: "2026-11-24T00:00:00Z",
  to: "2026-11-25T00:00:00Z",
  action: undefined,
  entity: undefined,
  before: undefined,
};
const authorizedContext = {
  isAuthenticated: () => true,
  getUserId: () => actor,
  getToken: () => "fixture-user-token",
} satisfies Pick<ToolContext, "isAuthenticated" | "getUserId" | "getToken">;

function context(authenticated = true): ToolContext {
  return { ...authorizedContext, isAuthenticated: () => authenticated } as ToolContext;
}

const pageFrom = (response: unknown) =>
  z.object({ structuredContent: z.object({ result: operationalAuditPage }) }).parse(response)
    .structuredContent.result;

let role: unknown;
let rows: unknown;
let total: number | null;
let databaseFailure: boolean;
const queryUrls: URL[] = [];
const checkedRoles: string[] = [];
const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(
    typeof input === "string" ? input : input instanceof URL ? input.href : input.url,
  );
  const headers = new Headers(init?.headers);
  if (url.pathname.endsWith("/rpc/has_role")) {
    expect(headers.get("authorization")).toBe("Bearer fixture-user-token");
    const payload = JSON.parse(String(init?.body));
    expect(payload._user_id).toBe(actor);
    checkedRoles.push(payload._role);
    return Response.json(role);
  }
  if (url.pathname.endsWith("/store_audit_log")) {
    expect(headers.get("authorization")).toBe("Bearer fixture-service-key");
    expect(headers.get("prefer")).toContain("count=exact");
    expect(url.searchParams.get("select")).toBe("id,created_at,action,entity");
    expect(url.searchParams.get("order")).toBe("created_at.desc,id.desc");
    queryUrls.push(url);
    if (databaseFailure) return Response.json({ message: "PRIVATE_DB_VALUE" }, { status: 500 });
    const responseHeaders = new Headers({ "content-type": "application/json" });
    if (total !== null)
      responseHeaders.set(
        "content-range",
        Array.isArray(rows) && rows.length ? "0-" + (rows.length - 1) + "/" + total : "*/" + total,
      );
    return new Response(JSON.stringify(rows), { status: 200, headers: responseHeaders });
  }
  throw new Error("Unexpected external request");
});

beforeEach(() => {
  role = true;
  rows = [row];
  total = 1;
  databaseFailure = false;
  queryUrls.length = 0;
  checkedRoles.length = 0;
  fetcher.mockClear();
  vi.stubEnv("SUPABASE_URL", "https://audit-fixture.invalid");
  vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "fixture-publishable-key");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "fixture-service-key");
  vi.stubGlobal("fetch", fetcher);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("Agent05 operational audit metadata authority", () => {
  it("rejects unauthenticated callers before any read", async () => {
    const response = await tool.handler({ ...window, limit: 1 }, context(false));
    expect(response.isError).toBe(true);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("uses the actual strict admin guard, denying non-admin and malformed role responses", async () => {
    role = false;
    expect((await tool.handler({ ...window, limit: 1 }, context())).isError).toBe(true);
    expect(checkedRoles).toEqual(["admin", "super_admin"]);
    expect(queryUrls).toHaveLength(0);
    role = "true";
    checkedRoles.length = 0;
    expect((await tool.handler({ ...window, limit: 1 }, context())).isError).toBe(true);
    expect(checkedRoles).toEqual(["admin"]);
    expect(queryUrls).toHaveLength(0);
  });

  it("returns only allowlisted metadata, with exact bounded filter and microsecond cursor", async () => {
    total = 2;
    const input = {
      ...window,
      action: "deploy" as const,
      entity: "store_deployment" as const,
      limit: 1,
    };
    const result = await tool.handler(input, context());
    expect(result.isError).not.toBe(true);
    const page = pageFrom(result);
    expect(page).toMatchObject({
      events: [row],
      count: 1,
      has_more: true,
      next_before: encodeAuditPageCursor(row),
      complete_audit_log: false,
    });
    const first = queryUrls[0];
    expect(first.searchParams.get("action")).toBe("in.(deploy)");
    expect(first.searchParams.get("entity")).toBe("in.(store_deployment)");
    expect(first.searchParams.getAll("created_at")).toEqual([
      "gte." + window.from,
      "lte." + window.to,
    ]);
    expect(first.searchParams.get("limit")).toBe("1");
    rows = [earlier];
    total = 1;
    const next = await tool.handler({ ...input, before: page.next_before! }, context());
    expect(pageFrom(next)).toMatchObject({
      events: [earlier],
      count: 1,
      has_more: false,
      next_before: null,
    });
    expect(queryUrls[1].searchParams.get("or")).toBe(
      "(created_at.lt." + timestamp + ",and(created_at.eq." + timestamp + ",id.lt." + row.id + "))",
    );
  });

  it.each([
    { ...window, from: "2026-02-30T00:00:00Z" },
    { ...window, from: window.to, to: window.from },
    { ...window, from: "2026-09-01T00:00:00Z" },
    { ...window, before: "invalid-cursor" },
    { ...window, before: encodeAuditPageCursor({ ...row, created_at: "2026-11-23T14:00:00Z" }) },
  ])("refuses invalid windows or cursors before a privileged read: %j", async (invalid) => {
    expect((await tool.handler({ ...invalid, limit: 1 }, context())).isError).toBe(true);
    expect(queryUrls).toHaveLength(0);
  });

  it.each([
    [{ ...row, actor: "PRIVATE_ACTOR" }],
    [{ ...row, action: "unrelated_private_action" }],
    [{ ...row, entity: "prayer_logs" }],
    [{ ...row, created_at: "2026-11-23T14:00:00Z" }],
    [row, row],
    [earlier, row],
    null,
  ])("fails closed for malformed, private, duplicate or out-of-scope rows", async (data) => {
    rows = data;
    total = Array.isArray(data) ? data.length : 1;
    const response = await tool.handler({ ...window, limit: 2 }, context());
    expect(response.isError).toBe(true);
    expect(JSON.stringify(response)).not.toContain("PRIVATE_ACTOR");
    expect(JSON.stringify(response)).not.toContain("prayer_logs");
  });

  it("rejects returned rows outside selected filters, not merely the allowlist", async () => {
    const response = await tool.handler({ ...window, action: "rollback", limit: 1 }, context());
    expect(response.isError).toBe(true);
  });

  it("does not accept a repeated continuation row or a missing exact count", async () => {
    expect(
      (await tool.handler({ ...window, limit: 1, before: encodeAuditPageCursor(row) }, context()))
        .isError,
    ).toBe(true);
    total = null;
    expect((await tool.handler({ ...window, limit: 1 }, context())).isError).toBe(true);
  });

  it("rejects a hidden database page cap",async()=>{
    rows=[row];total=3;
    expect((await tool.handler({...window,limit:2},context())).isError).toBe(true);
  });

  it("represents verified empty pages honestly and keeps database errors private", async () => {
    rows = [];
    total = 0;
    const result = await tool.handler({ ...window, limit: 1 }, context());
    expect(pageFrom(result)).toMatchObject({
      events: [],
      count: 0,
      has_more: false,
      complete_audit_log: false,
    });
    total = 1;
    expect((await tool.handler({ ...window, limit: 1 }, context())).isError).toBe(true);
    databaseFailure = true;
    const failure = await tool.handler({ ...window, limit: 1 }, context());
    expect(failure.isError).toBe(true);
    expect(JSON.stringify(failure)).not.toContain("PRIVATE_DB_VALUE");
  });
});
