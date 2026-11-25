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
  guardError: (x: any) => ({ isError: true, structuredContent: { error: x } }),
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
    redeemConfirmTokens: async (_sb: any, input: any) => {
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
const cmd = workflowCommand.parse({
  op: "create",
  request_id: "22222222-2222-4222-8222-222222222222",
  body: { name: "QA", trigger: "daily", condition: "always", actions: ["catalog_snapshot"] },
});
beforeEach(() => {
  g.allowed = true;
  g.actor = "11111111-1111-4111-8111-111111111111";
  g.rpc.mockReset().mockResolvedValue({ data: { id: "job", state: "draft" }, error: null });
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
    expect((await (manage as any).handler({ command: cmd }, {})).isError).toBe(true);
    expect((await (list as any).handler({}, {})).isError).toBe(true);
    expect(g.rpc).not.toHaveBeenCalled();
  });
  it("preview is nonmutating, signed token binds actor and exact payload", async () => {
    const prev = await (manage as any).handler({ command: cmd }, {});
    const token = prev.structuredContent.confirm_token;
    expect(token).toBeTruthy();
    expect(g.rpc).not.toHaveBeenCalled();
    const changed = { ...cmd, body: { ...(cmd as any).body, name: "changed" } };
    expect(
      (await (manage as any).handler({ command: changed, confirm_token: token }, {})).isError,
    ).toBe(true);
    expect(g.rpc).not.toHaveBeenCalled();
    const receipt = await (manage as any).handler({ command: cmd, confirm_token: token }, {});
    expect(receipt.structuredContent.workflow_command.receipt.state).toBe("draft");
    expect(g.rpc).toHaveBeenCalledWith(
      "omni_workflow_control",
      expect.objectContaining({
        p_actor: g.actor,
        p_op: "create",
        p_body: expect.objectContaining({ request_id: (cmd as any).request_id }),
      }),
    );
  });
  it("used token cannot run the mutation and failed reads are not empty successes", async () => {
    const prev = await (manage as any).handler({ command: cmd }, {});
    g.redeem.mockResolvedValue({ ok: false, code: "confirm_token_used" });
    expect(
      (
        await (manage as any).handler(
          { command: cmd, confirm_token: prev.structuredContent.confirm_token },
          {},
        )
      ).isError,
    ).toBe(true);
    expect(g.rpc).not.toHaveBeenCalled();
    g.rpc.mockResolvedValue({ data: null, error: { message: "read error" } });
    expect((await (list as any).handler({}, {})).isError).toBe(true);
  });
});
