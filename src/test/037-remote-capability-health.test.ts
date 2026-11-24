import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { REMOTE_MERCHANT_FAMILIES, merchantCapabilitySnapshot } from "@/lib/mcp/remote-commerce-capabilities";
import remoteHealthTool from "@/lib/mcp/tools/store-remote-health";

const state = vi.hoisted(() => ({ merchantRole: vi.fn() }));

vi.mock("@/lib/mcp/tools/_staff", () => ({
  STORE_ROLES: ["admin", "super_admin", "store_manager"],
  requireStaff: state.merchantRole,
  guardStaffError: (g: { code: string; error: string }) => ({
    isError: true,
    structuredContent: { error: { code: g.code, message: g.error } },
  }),
}));
vi.mock("@/lib/mcp/tools/_admin", () => ({
  jsonResult: (value: unknown, key: string) => ({
    structuredContent: { [key]: value },
    content: [{ type: "text", text: JSON.stringify(value) }],
  }),
}));

describe("Spec 037 remote merchant capability discovery", () => {
  beforeEach(() => {
    state.merchantRole.mockReset();
    state.merchantRole.mockResolvedValue({ ok: true, role: "store_manager", userId: "private-user-id" });
  });

  it("retains exactly 16 stable families with unique identifiers and explicit gaps", () => {
    const rows = merchantCapabilitySnapshot();
    expect(rows).toHaveLength(16);
    expect(new Set(rows.map((row) => row.family)).size).toBe(16);
    expect(rows.every((row) => row.remaining_acceptance.length > 10)).toBe(true);
  });

  it("never treats source declarations as remote write or laptop-off acceptance", () => {
    for (const row of merchantCapabilitySnapshot()) {
      expect(row.remote_write_verified).toBe(false);
      expect(row.pc_off_execution_verified).toBe(false);
    }
  });

  it("does not invent collection CRUD tool registrations", () => {
    const collection = REMOTE_MERCHANT_FAMILIES.find((row) => row.family === "collections");
    expect(collection?.sourceTools).toContain("store_collection_drafts");
    expect(collection?.gap).toMatch(/remote acceptance unverified/);
  });

  it("registers the tool within the actual MCP registry", () => {
    const index = readFileSync(resolve(process.cwd(), "src/lib/mcp/index.ts"), "utf8");
    expect(index).toContain('import storeRemoteHealthTool from "./tools/store-remote-health";');
    expect(index).toContain("    storeRemoteHealthTool,");
  });

  it("checks merchant authorization and refuses a denied role", async () => {
    state.merchantRole.mockResolvedValue({ ok: false, code: "forbidden", error: "Merchant role required" });
    const result = await (remoteHealthTool as any).handler({ include_capabilities: true }, {});
    expect(result.isError).toBe(true);
    expect(result.structuredContent.error.code).toBe("forbidden");
  });

  it("returns role-scoped connection truth, source candidates and no secret or actor ID", async () => {
    const result = await (remoteHealthTool as any).handler({ include_capabilities: true }, {});
    const payload = result.structuredContent.remote_health;
    expect(payload.result).toBe("authenticated_staff_remote_handler_executed");
    expect(payload.oauth_role_check).toBe("passed");
    expect(payload.hosted_pc_off_acceptance).toBe("NOT_TESTED");
    expect(payload.capabilities).toHaveLength(16);
    expect(remoteHealthTool.outputSchema?.remote_health.safeParse(payload).success).toBe(true);
    const serialized = JSON.stringify(result);
    expect(serialized).not.toContain("private-user-id");
    expect(serialized).not.toContain("SUPABASE_SERVICE_ROLE_KEY");
    expect(serialized).not.toContain("HITPAY_LIVE_API_KEY");
  });

  it("reports only sanitized SDK-verified OAuth scope names, never caller secrets", async () => {
    const result = await (remoteHealthTool as any).handler(
      { include_capabilities: false },
      { getScopes: () => ["openid", "store:read", "secret token\nmalicious", "email"] },
    );
    const health = result.structuredContent.remote_health;
    expect(health.granted_oauth_scopes).toEqual(["openid", "store:read", "email"]);
    expect(health.scope_enforcement).toMatch(/ROLE_ONLY_CURRENTLY/);
    expect(JSON.stringify(result)).not.toContain("malicious");
  });

  it("allows bounded health output without capability details", async () => {
    const result = await (remoteHealthTool as any).handler({ include_capabilities: false }, {});
    expect(result.structuredContent.remote_health.capabilities).toBeUndefined();
    expect(remoteHealthTool.outputSchema?.remote_health.safeParse(result.structuredContent.remote_health).success).toBe(true);
  });
});
