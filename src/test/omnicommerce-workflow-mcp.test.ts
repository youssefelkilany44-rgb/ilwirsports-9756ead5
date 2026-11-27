import { beforeEach, describe, expect, it, vi } from "vitest";
import { workflowCommand, validateConfig } from "@/lib/omni-workflow-policy";
import manage from "@/lib/mcp/tools/store-manage-workflow";
import list from "@/lib/mcp/tools/store-list-workflow-runs";
const g = vi.hoisted(() => ({
  allowed: true,
  rpc: vi.fn(),
  redeem: vi.fn(),
  actor: "11111111-1111-4111-8111-111111111111",
}));
vi.mock("@/lib/mcp/tools/_admin", () => ({
  requireAdmin: async () =>
    g.allowed ? { ok: true, userId: g.actor } : { ok: false, code: "forbidden", error: "Denied" },
  guardError: (x: unknown) => ({ isError: true, structuredContent: { error: x } }),
  errorResult: (message: string, code: string) => ({
    isError: true,
    structuredContent: { error: { message, code } },
  }),
  jsonResult: (value: unknown, key?: string) => ({
    structuredContent: key ? { [key]: value } : value,
  }),
  supabaseServiceRole: () => ({ rpc: g.rpc }),
}));
vi.mock("@/lib/mcp/tools/_confirm-token", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/mcp/tools/_confirm-token")>();
  return {
    ...real,
    redeemConfirmTokens: async (
      _sb: unknown,
      input: Parameters<typeof real.redeemConfirmTokens>[1],
    ) => {
      const e = input.entries[0];
      const check = real.verifyConfirmToken({
        token: e.token,
        actorId: input.actorId,
        tool: input.tool,
        target: e.target,
        fingerprint: e.fingerprint,
      });
      if (!check.ok) return check;
      return g.redeem();
    },
  };
});
const parsed = workflowCommand.parse({
  op: "create",
  request_id: "22222222-2222-4222-8222-222222222222",
  body: { name: "QA", trigger: "daily", condition: "always", actions: ["catalog_snapshot"] },
});
if (parsed.op !== "create") throw new Error("Expected create fixture");
const cmd = parsed;
type Handler = {
  handler(
    input: Record<string, unknown>,
    ctx: Record<string, unknown>,
  ): Promise<{
    isError?: boolean;
    structuredContent: { workflow_command: { confirm_token: string; receipt: { state: string } } };
  }>;
};
const manageHandler = manage as unknown as Handler;
const listHandler = list as unknown as Handler;
beforeEach(() => {
  g.allowed = true;
  g.actor = "11111111-1111-4111-8111-111111111111";
  g.rpc.mockReset().mockResolvedValue({
    data: {
      id: "33333333-3333-4333-8333-333333333333",
      name: "QA",
      trigger_kind: "daily",
      condition_kind: "always",
      actions: ["catalog_snapshot"],
      state: "draft",
      version: 1,
      updated_at: "2026-11-27T00:00:00Z",
    },
    error: null,
  });
  g.redeem.mockReset().mockResolvedValue({ ok: true });
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "isolated-test-only-key");
});
describe("workflow MCP real handler boundary", () => {
  it("rejects arbitrary actions and invalid trigger/action combinations", () => {
    expect(
      workflowCommand.safeParse({
        ...cmd,
        body: { name: "QA", trigger: "daily", condition: "always", actions: ["exec"] },
      }).success,
    ).toBe(false);
    expect(
      validateConfig({
        name: "QA",
        trigger: "daily",
        condition: "always",
        actions: ["article_research"],
      }),
    ).toBe(false);
  });
  it("denies nonadmin before querying or previewing", async () => {
    g.allowed = false;
    expect((await manageHandler.handler({ command: cmd }, {})).isError).toBe(true);
    expect((await listHandler.handler({}, {})).isError).toBe(true);
    expect(g.rpc).not.toHaveBeenCalled();
  });
  it("preview is nonmutating, signed token binds actor and exact payload", async () => {
    const prev = await manageHandler.handler({ command: cmd }, {});
    const token = prev.structuredContent.workflow_command.confirm_token;
    expect(token).toBeTruthy();
    expect(g.rpc).not.toHaveBeenCalled();
    const changed = { ...cmd, body: { ...cmd.body, name: "changed" } };
    expect(
      (await manageHandler.handler({ command: changed, confirm_token: token }, {})).isError,
    ).toBe(true);
    expect(g.rpc).not.toHaveBeenCalled();
    const receipt = await manageHandler.handler({ command: cmd, confirm_token: token }, {});
    expect(receipt.structuredContent.workflow_command.receipt.state).toBe("draft");
    expect(g.rpc).toHaveBeenCalledWith(
      "omni_workflow_control",
      expect.objectContaining({
        p_actor: g.actor,
        p_op: "create",
        p_body: expect.objectContaining({ request_id: cmd.request_id }),
      }),
    );
  });
  it("used token cannot run the mutation and failed reads are not empty successes", async () => {
    const prev = await manageHandler.handler({ command: cmd }, {});
    g.redeem.mockResolvedValue({ ok: false, code: "confirm_token_used" });
    expect(
      (
        await manageHandler.handler(
          { command: cmd, confirm_token: prev.structuredContent.workflow_command.confirm_token },
          {},
        )
      ).isError,
    ).toBe(true);
    expect(g.rpc).not.toHaveBeenCalled();
    g.rpc.mockResolvedValue({ data: null, error: { message: "read error" } });
    expect((await listHandler.handler({}, {})).isError).toBe(true);
  });
});
