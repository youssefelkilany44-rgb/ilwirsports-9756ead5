import { beforeEach, describe, expect, it, vi } from "vitest";
const h = vi.hoisted(() => ({ guard: vi.fn(), resolve: vi.fn() }));
vi.mock("@lovable.dev/mcp-js", () => ({ defineTool: (tool: unknown) => tool }));
vi.mock("@/lib/mcp/tools/_staff", () => ({
  requireStaff: h.guard,
  guardStaffError: () => ({ isError: true, code: "staff_required" }),
}));
vi.mock("@/lib/mcp/tools/_admin", () => ({
  jsonResult: (value: unknown, key: string) => ({ [key]: value }),
  errorResult: (message: string, code: string) => ({ isError: true, message, code }),
}));
vi.mock("@/lib/store/free-reward-policy.server", () => ({ resolveFreeRewardScope: h.resolve }));
import adapter from "@/lib/mcp/tools/admin-resolve-free-product-reward-scope";
import { FreeRewardError } from "@/lib/store/free-reward-errors";
import type { FreeRewardScopeResolution } from "@/lib/store/free-reward-policy";
import { ACTOR, SOURCE, PRODUCT, COLLECTION, resolution } from "./fixtures/free-reward-scope";

const tool = adapter as unknown as {
  annotations: Record<string, boolean>;
  handler: (
    input: unknown,
    ctx: unknown,
  ) => Promise<{
    result?: FreeRewardScopeResolution;
    isError?: boolean;
    code?: string;
    message?: string;
  }>;
};
const input = {
  source_product_id: SOURCE,
  currency: "MYR",
  scope: { version: 1, product_ids: [PRODUCT], collection_ids: [COLLECTION] },
};
beforeEach(() => {
  h.guard.mockReset().mockResolvedValue({ ok: true, userId: ACTOR, roles: ["admin"] });
  h.resolve.mockReset().mockResolvedValue(resolution());
});

describe("read-only MCP reward scope adapter", () => {
  it("requires admin/super_admin before calling the shared resolver", async () => {
    h.guard.mockResolvedValueOnce({ ok: false });
    const ctx = { user: "fixture" };
    expect(await tool.handler(input, ctx)).toMatchObject({ isError: true, code: "staff_required" });
    expect(h.guard).toHaveBeenCalledWith(ctx, ["admin", "super_admin"]);
    expect(h.resolve).not.toHaveBeenCalled();
  });
  it("delegates the exact selector request using the verified actor and returns unknown costs", async () => {
    expect(await tool.handler(input, {})).toEqual({ result: resolution() });
    expect(h.resolve).toHaveBeenCalledWith(ACTOR, input);
    expect(tool.annotations).toEqual({
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    });
  });
  it("returns a bounded actionable scope error without an invented partial result", async () => {
    h.resolve.mockRejectedValueOnce(new FreeRewardError("FREE_REWARD_SCOPE_TARGET_LIMIT"));
    const result = await tool.handler(input, {});
    expect(result).toMatchObject({ isError: true, code: "FREE_REWARD_SCOPE_TARGET_LIMIT" });
    expect(result.message).toContain("more than 50");
    expect(result).not.toHaveProperty("result");
  });
});
