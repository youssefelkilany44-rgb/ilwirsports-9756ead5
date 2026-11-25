import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ToolContext } from "@lovable.dev/mcp-js";
import { paidJobPage } from "./fixtures/paid-job-read";
const fixture = vi.hoisted(() => ({ guard: vi.fn(), read: vi.fn() }));
vi.mock("@/lib/mcp/tools/_admin", async () => ({
  ...(await vi.importActual<typeof import("@/lib/mcp/tools/_admin")>("@/lib/mcp/tools/_admin")),
  requireAdmin: fixture.guard,
}));
vi.mock("@/lib/store/background-jobs.server", () => ({ readStoreBackgroundJobs: fixture.read }));
import tool from "@/lib/mcp/tools/store-get-background-jobs";
// The installed defineTool constructs this definition; only auth/service boundaries are doubled.
const definition = tool as unknown as {
  name: string;
  annotations: Record<string, boolean>;
  outputSchema: Record<string, unknown>;
  handler: (
    input: { family: "paid_delivery"; limit: number },
    context: ToolContext,
  ) => Promise<{ structuredContent?: unknown; isError?: boolean }>;
};
const context = {} as ToolContext;
beforeEach(() => {
  fixture.guard.mockReset().mockResolvedValue({ ok: true, userId: "current-admin" });
  fixture.read.mockReset().mockResolvedValue(paidJobPage());
});
describe("canonical paid-job MCP adapter", () => {
  it("delegates the canonical read to the same actor-checked service and publishes its bounded schema", async () => {
    const result = await definition.handler({ family: "paid_delivery", limit: 25 }, context);
    expect(definition.name).toBe("store_get_background_jobs");
    expect(definition.annotations).toMatchObject({
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    });
    expect(fixture.read).toHaveBeenCalledWith("current-admin", {
      family: "paid_delivery",
      limit: 25,
    });
    expect(result.structuredContent).toEqual(paidJobPage());
    expect(definition.outputSchema).toHaveProperty("provider_delivery_verified");
  });
  it.each(["unauthenticated", "forbidden", "role_check_failed"])(
    "denies %s before any private read",
    async (code) => {
      fixture.guard.mockResolvedValue({ ok: false, code, error: "Access refused" });
      const result = await definition.handler({ family: "paid_delivery", limit: 25 }, context);
      expect(result).toMatchObject({ isError: true });
      expect(fixture.read).not.toHaveBeenCalled();
      expect(result.structuredContent).toMatchObject({ error: { code } });
    },
  );
  it.each([
    { message: "Admin access required", code: "forbidden" },
    { message: "BACKGROUND_JOBS_CURSOR_INVALID", code: "invalid_cursor" },
    { message: "BACKGROUND_JOBS_INVALID", code: "backend_contract_error" },
    { message: "private credential and customer@example.invalid", code: "backend_unavailable" },
  ])("returns safe $code evidence without raw service details", async ({ message, code }) => {
    fixture.read.mockRejectedValue(new Error(message));
    const result = await definition.handler({ family: "paid_delivery", limit: 25 }, context);
    expect(result).toMatchObject({ isError: true });
    expect(result.structuredContent).toMatchObject({ error: { code } });
    expect(JSON.stringify(result)).not.toMatch(/credential|customer@/);
  });
});
