import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const auditRows = vi.hoisted(() => [] as Array<Record<string, unknown>>);

vi.mock("@supabase/supabase-js", () => ({
  createClient: vi.fn(() => ({
    from: vi.fn(() => ({
      insert: vi.fn(async (row: Record<string, unknown>) => {
        auditRows.push(row);
        return { error: null };
      }),
    })),
  })),
}));

import { wrapTool } from "@/lib/mcp/_telemetry";

const originalUrl = process.env.SUPABASE_URL;
const originalServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

describe("MCP safe error telemetry", () => {
  beforeEach(() => {
    auditRows.length = 0;
    process.env.SUPABASE_URL = "https://telemetry-test.invalid";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "test-only-service-role-key";
  });

  afterAll(() => {
    if (originalUrl === undefined) delete process.env.SUPABASE_URL;
    else process.env.SUPABASE_URL = originalUrl;
    if (originalServiceRoleKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = originalServiceRoleKey;
  });

  it("returns and audits only the static classification for a thrown database error", async () => {
    const rawDetail = "permission denied for relation products; service_role_key=never-return-this";
    const tool = {
      name: "store_get_import_status",
      handler: async () => {
        throw Object.assign(new Error(rawDetail), { code: "42501" });
      },
    } as any;
    const ctx = {
      isAuthenticated: () => true,
      getUserId: () => "admin-user",
    } as any;

    const response: any = await (wrapTool(tool) as any).handler({}, ctx);
    await vi.waitFor(() => expect(auditRows).toHaveLength(1));

    expect(response.structuredContent.error.code).toBe("not_permitted");
    expect(JSON.stringify(response)).not.toContain(rawDetail);
    expect(JSON.stringify(auditRows[0])).not.toContain(rawDetail);
    expect(auditRows[0]).toMatchObject({ error_code: "not_permitted" });
    expect(auditRows[0].error_message).toBe("This account is not allowed to do that.");
  });

  it("normalizes rate-limit and empty-handler results to the shared tool error line", async () => {
    const ctx = {
      isAuthenticated: () => true,
      getUserId: () => "admin-user",
    } as any;
    const rateLimitedTool = wrapTool({
      name: "safe_error_rate_limit",
      handler: async () => ({ content: [{ type: "text", text: "ok" }], isError: false }),
    } as any) as any;

    let response: any;
    for (let call = 0; call < 60; call += 1) {
      response = await rateLimitedTool.handler({}, ctx);
    }
    auditRows.length = 0;
    response = await rateLimitedTool.handler({}, ctx);

    expect(response.isError).toBe(true);
    expect(response.content[0].text).toMatch(/^\[rate_limited\] safe_error_rate_limit: .+ — .+$/);
    expect(response.structuredContent.error.code).toBe("rate_limited");
    await vi.waitFor(() => expect(auditRows).toHaveLength(1));

    const emptyResultTool = wrapTool({
      name: "safe_error_empty_result",
      handler: async () => null,
    } as any) as any;
    response = await emptyResultTool.handler({}, ctx);

    expect(response.isError).toBe(true);
    expect(response.content[0].text).toMatch(/^\[empty_result\] safe_error_empty_result: .+ — .+$/);
    expect(response.structuredContent.error).toMatchObject({ code: "empty_result", hint: expect.any(String) });
  });
});
