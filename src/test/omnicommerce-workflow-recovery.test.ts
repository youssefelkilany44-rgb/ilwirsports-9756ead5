import { beforeEach, describe, expect, it, vi } from "vitest";
import manage from "@/lib/mcp/tools/store-manage-workflow";
import { workflowCommand, type WorkflowCommand } from "@/lib/omni-workflow-policy";
import {
  CONFIRM_TOKEN_TTL_MS,
  fingerprintConfirmState,
  issueConfirmToken,
} from "@/lib/mcp/tools/_confirm-token";

type Mutation = Exclude<WorkflowCommand, { op: "list" }>;
type RpcArgs = { p_actor: string; p_op: string; p_body: Record<string, unknown> };
type RpcResult = { data: unknown; error: { message: string } | null };
type Nonce = { nonce: string; actor_id: string; tool: string };
type ToolResult = { isError?: boolean; structuredContent: Record<string, unknown> };
type Saved = {
  request_id: string;
  operation: string;
  mode: string;
  receipt: Record<string, unknown>;
};
const stub = vi.hoisted(() => ({
  allowed: true,
  actor: "11111111-1111-4111-8111-111111111111",
  rpc: vi.fn<(name: string, args: RpcArgs) => Promise<RpcResult>>(),
  insert: vi.fn<(row: Nonce) => Promise<{ error: { code: string } | null }>>(),
  tables: [] as string[],
}));
vi.mock("@/lib/mcp/tools/_admin", () => ({
  requireAdmin: async () =>
    stub.allowed
      ? { ok: true, userId: stub.actor }
      : { ok: false, code: "forbidden", error: "Denied" },
  guardError: (value: unknown) => ({ isError: true, structuredContent: { error: value } }),
  errorResult: (message: string, code: string) => ({
    isError: true,
    structuredContent: { error: { message, code } },
  }),
  jsonResult: (value: Record<string, unknown>, key?: string) => ({
    structuredContent: key ? { [key]: value } : value,
  }),
  supabaseServiceRole: () => ({
    rpc: stub.rpc,
    from: (table: string) => {
      stub.tables.push(table);
      return { insert: stub.insert };
    },
  }),
}));

const ADMIN = "11111111-1111-4111-8111-111111111111";
const REQUEST = "22222222-2222-4222-8222-222222222222";
const WORKFLOW = "33333333-3333-4333-8333-333333333333";
const RUN = "44444444-4444-4444-8444-444444444444";
const PRODUCT = "55555555-5555-4555-8555-555555555555";
const OTHER = "66666666-6666-4666-8666-666666666666";
const STAMP = "2026-11-25T01:00:00.123456+00:00";
const config = {
  name: "Fixture workflow",
  trigger: "daily",
  condition: "always",
  actions: ["catalog_snapshot"],
};
const command = (op: Mutation["op"] = "create", body?: Record<string, unknown>): Mutation => {
  const defaults: Record<Mutation["op"], Record<string, unknown>> = {
    create: config,
    edit: { ...config, id: WORKFLOW, version: 3 },
    activate: { id: WORKFLOW, version: 3 },
    pause: { id: WORKFLOW, version: 3 },
    test: { id: WORKFLOW, version: 3, product_id: PRODUCT },
    retry: { id: RUN },
    cancel: { id: RUN },
    acknowledge: { id: RUN },
    budget: { version: 3, daily_attempt_limit: 40, max_per_tick: 4 },
  };
  return workflowCommand.parse({ op, request_id: REQUEST, body: body ?? defaults[op] }) as Mutation;
};
const run = (cmd: WorkflowCommand, token?: string): Promise<ToolResult> =>
  (
    manage as unknown as {
      handler: (
        input: { command: WorkflowCommand; confirm_token?: string },
        ctx: unknown,
      ) => Promise<ToolResult>;
    }
  ).handler({ command: cmd, confirm_token: token }, {});
const saved = (result: ToolResult) =>
  result.structuredContent.workflow_command as Saved | undefined;
const errorCode = (result: ToolResult) =>
  (result.structuredContent.error as { code?: string } | undefined)?.code;
const tokenFor = (cmd: Mutation, expired = false) =>
  issueConfirmToken({
    actorId: ADMIN,
    tool: "store_manage_workflow",
    target: cmd.request_id,
    fingerprint: fingerprintConfirmState(cmd),
    nowMs: expired ? Date.now() - CONFIRM_TOKEN_TTL_MS - 1 : Date.now(),
  });
function resultFor(cmd: Mutation): Record<string, unknown> {
  if (cmd.op === "budget")
    return {
      singleton: true,
      version: cmd.body.version + 1,
      daily_attempt_limit: cmd.body.daily_attempt_limit,
      max_per_tick: cmd.body.max_per_tick,
      updated_at: STAMP,
    };
  if (cmd.op === "create" || cmd.op === "edit" || cmd.op === "activate" || cmd.op === "pause") {
    const c = cmd.op === "create" || cmd.op === "edit" ? cmd.body : config;
    return {
      id: cmd.op === "create" ? WORKFLOW : cmd.body.id,
      name: c.name,
      trigger_kind: c.trigger,
      condition_kind: c.condition,
      actions: c.actions,
      version: cmd.op === "create" ? 1 : cmd.body.version + 1,
      state: cmd.op === "activate" ? "active" : cmd.op === "pause" ? "paused" : "draft",
      active_since: cmd.op === "activate" ? STAMP : null,
      dispatch_checked_at: null,
      updated_at: STAMP,
    };
  }
  return {
    id: cmd.op === "test" || cmd.op === "retry" ? OTHER : cmd.body.id,
    workflow_id: WORKFLOW,
    workflow_version: cmd.op === "test" ? cmd.body.version : 3,
    event_key: cmd.op === "retry" ? `retry:${cmd.body.id}` : `test:${OTHER}`,
    source_event_key: cmd.op === "retry" ? `test:${OTHER}` : null,
    product_id: cmd.op === "test" ? (cmd.body.product_id ?? null) : PRODUCT,
    retry_of: cmd.op === "retry" ? cmd.body.id : null,
    condition_kind: "always",
    actions: ["catalog_snapshot"],
    test_mode: cmd.op === "test",
    state: cmd.op === "acknowledge" ? "dead_letter" : cmd.op === "cancel" ? "cancelled" : "queued",
    attempts: cmd.op === "acknowledge" ? 3 : 0,
    next_attempt_at: STAMP,
    steps: [],
    last_error: null,
    failed_action: null,
    attempt_history: [],
    created_at: STAMP,
    finished_at: cmd.op === "acknowledge" || cmd.op === "cancel" ? STAMP : null,
    acknowledged_at: cmd.op === "acknowledge" ? STAMP : null,
  };
}
type Stored = { state: "recorded"; request_id: string; operation: string; receipt: unknown };
let records: Map<string, Stored>;
let nonces: Set<string>;
let hidden: boolean;
let loseResponse: "none" | "error" | "throw";
let committed: number;
const keyFor = (actor: string, request: string) => `${actor}:${request}`;
const seed = (cmd: Mutation, receipt: unknown = resultFor(cmd), actor = ADMIN) => {
  const row: Stored = { state: "recorded", request_id: cmd.request_id, operation: cmd.op, receipt };
  records.set(keyFor(actor, cmd.request_id), row);
  return row;
};
async function rpc(name: string, args: RpcArgs): Promise<RpcResult> {
  expect(name).toBe("omni_workflow_control");
  const request = String(args.p_body.request_id);
  const prior = records.get(keyFor(args.p_actor, request));
  if (args.p_op === "receipt")
    return {
      data: hidden ? { state: "not_found" } : (prior ?? { state: "not_found" }),
      error: null,
    };
  const cmd = workflowCommand.parse({
    op: args.p_op,
    request_id: request,
    body: args.p_body,
  }) as Mutation;
  const receipt = resultFor(cmd);
  if (!prior) {
    seed(cmd, receipt, args.p_actor);
    committed += 1;
  }
  if (loseResponse !== "none") {
    hidden = true;
    if (loseResponse === "throw") throw new Error("fixture transport lost after commit");
    return { data: null, error: { message: "fixture transport lost after commit" } };
  }
  return { data: prior?.receipt ?? receipt, error: null };
}
beforeEach(() => {
  stub.allowed = true;
  stub.actor = ADMIN;
  stub.tables = [];
  records = new Map();
  nonces = new Set();
  hidden = false;
  loseResponse = "none";
  committed = 0;
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "isolated-workflow-fixture-key");
  stub.rpc.mockReset().mockImplementation(rpc);
  stub.insert.mockReset().mockImplementation(async (row) => {
    if (nonces.has(row.nonce)) return { error: { code: "23505" } };
    nonces.add(row.nonce);
    return { error: null };
  });
});
const mutationCalls = () => stub.rpc.mock.calls.filter(([, args]) => args.p_op !== "receipt");

describe("actual workflow MCP lost-response recovery", () => {
  it.each(["create", "edit"] as const)(
    "recovers an original lost %s response with the same spent token",
    async (op) => {
      const cmd = command(op);
      const token = tokenFor(cmd);
      loseResponse = "error";
      expect((await run(cmd, token)).isError).toBe(true);
      expect(committed).toBe(1);
      const insertCount = stub.insert.mock.calls.length;
      hidden = false;
      const recovered = await run(cmd, token);
      expect(saved(recovered)).toMatchObject({
        mode: "reconciled",
        request_id: REQUEST,
        operation: op,
        receipt: resultFor(cmd),
      });
      expect(stub.insert).toHaveBeenCalledTimes(insertCount);
      expect(mutationCalls()).toHaveLength(1);
      expect(committed).toBe(1);
    },
  );

  it("recovers a thrown transport loss without treating it as a rollback", async () => {
    const cmd = command();
    const token = tokenFor(cmd);
    loseResponse = "throw";
    expect(errorCode(await run(cmd, token))).toBe("workflow_outcome_unknown");
    hidden = false;
    expect(saved(await run(cmd, token))?.mode).toBe("reconciled");
    expect(mutationCalls()).toHaveLength(1);
  });

  it("returns the saved historical result after a later workflow edit", async () => {
    const cmd = command();
    seed(cmd);
    const original = resultFor(cmd);
    const currentRow = { ...original, name: "Later configuration", version: 9, state: "paused" };
    expect(currentRow).not.toEqual(original);
    const result = await run(cmd, tokenFor(cmd));
    expect(saved(result)?.receipt).toEqual(original);
    expect(stub.rpc.mock.calls[0][1]).toEqual({
      p_actor: ADMIN,
      p_op: "receipt",
      p_body: { request_id: REQUEST },
    });
    expect(stub.insert).not.toHaveBeenCalled();
    expect(mutationCalls()).toHaveLength(0);
  });

  it("preview stays nonmutating even when the request already has a receipt", async () => {
    const cmd = command();
    seed(cmd);
    const preview = await run(cmd);
    expect(preview.structuredContent.mode).toBe("preview");
    expect(typeof preview.structuredContent.confirm_token).toBe("string");
    expect(stub.rpc).not.toHaveBeenCalled();
    expect(stub.insert).not.toHaveBeenCalled();
  });

  it("fresh confirmation reads first, then consumes one nonce and saves once", async () => {
    const cmd = command();
    const result = await run(cmd, tokenFor(cmd));
    expect(saved(result)).toMatchObject({ mode: "confirmed", receipt: resultFor(cmd) });
    expect(stub.rpc.mock.calls.map(([, a]) => a.p_op)).toEqual(["receipt", "create"]);
    expect(stub.insert).toHaveBeenCalledTimes(1);
    expect(stub.tables).toEqual(["mcp_confirm_token_uses"]);
    expect(committed).toBe(1);
  });

  it("a duplicate recovers without redeeming its nonce again", async () => {
    const cmd = command();
    const token = tokenFor(cmd);
    await run(cmd, token);
    expect(saved(await run(cmd, token))?.mode).toBe("reconciled");
    expect(stub.insert).toHaveBeenCalledTimes(1);
    expect(mutationCalls()).toHaveLength(1);
  });

  it("bounds a concurrent loser to reads until the winning command commits", async () => {
    const cmd = command();
    const token = tokenFor(cmd);
    let release: () => void = () => {
      throw new Error("write not entered");
    };
    let entered: () => void = () => {
      throw new Error("waiter not set");
    };
    const started = new Promise<void>((resolve) => {
      entered = resolve;
    });
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    stub.rpc.mockImplementation(async (name, args) => {
      if (args.p_op !== "receipt") {
        entered();
        await gate;
      }
      return rpc(name, args);
    });
    const winner = run(cmd, token);
    await started;
    expect(errorCode(await run(cmd, token))).toBe("workflow_outcome_unknown");
    expect(committed).toBe(0);
    release();
    expect(saved(await winner)?.mode).toBe("confirmed");
    expect(saved(await run(cmd, token))?.mode).toBe("reconciled");
    expect(mutationCalls()).toHaveLength(1);
    expect(committed).toBe(1);
  });

  it("recovers a winner that commits between lookup and nonce conflict", async () => {
    const cmd = command();
    stub.insert.mockImplementation(async () => {
      seed(cmd);
      return { error: { code: "23505" } };
    });
    expect(saved(await run(cmd, tokenFor(cmd)))?.mode).toBe("reconciled");
    expect(stub.rpc.mock.calls.map(([, a]) => a.p_op)).toEqual(["receipt", "receipt"]);
    expect(mutationCalls()).toHaveLength(0);
  });

  it("spent token with no visible receipt is unknown and never reissues", async () => {
    const cmd = command();
    stub.insert.mockResolvedValue({ error: { code: "23505" } });
    expect(errorCode(await run(cmd, tokenFor(cmd)))).toBe("workflow_outcome_unknown");
    expect(stub.rpc.mock.calls.map(([, a]) => a.p_op)).toEqual(["receipt", "receipt"]);
    expect(mutationCalls()).toHaveLength(0);
  });

  it("expired token can read only its exact saved result", async () => {
    const cmd = command();
    seed(cmd);
    expect(saved(await run(cmd, tokenFor(cmd, true)))?.mode).toBe("reconciled");
    expect(stub.insert).not.toHaveBeenCalled();
    expect(mutationCalls()).toHaveLength(0);
  });

  it("expired unrecorded token never creates a new command", async () => {
    const cmd = command();
    expect(errorCode(await run(cmd, tokenFor(cmd, true)))).toBe("confirm_token_expired");
    expect(stub.insert).not.toHaveBeenCalled();
    expect(mutationCalls()).toHaveLength(0);
    expect(committed).toBe(0);
  });

  it("rechecks expiry at redemption after a slow read", async () => {
    const cmd = command();
    const token = tokenFor(cmd);
    const future = Date.now() + CONFIRM_TOKEN_TTL_MS + 1;
    stub.rpc.mockImplementation(async (name, args) => {
      const result = await rpc(name, args);
      vi.spyOn(Date, "now").mockReturnValue(future);
      return result;
    });
    try {
      expect(errorCode(await run(cmd, token))).toBe("confirm_token_expired");
      expect(stub.insert).not.toHaveBeenCalled();
      expect(mutationCalls()).toHaveLength(0);
    } finally {
      vi.restoreAllMocks();
    }
  });

  it("does not initiate a workflow write when the token expires during nonce persistence", async () => {
    const cmd = command();
    const token = tokenFor(cmd);
    const future = Date.now() + CONFIRM_TOKEN_TTL_MS + 1;
    stub.insert.mockImplementation(async (row) => {
      nonces.add(row.nonce);
      vi.spyOn(Date, "now").mockReturnValue(future);
      return { error: null };
    });
    try {
      expect(errorCode(await run(cmd, token))).toBe("confirm_token_expired");
      expect(stub.insert).toHaveBeenCalledTimes(1);
      expect(mutationCalls()).toHaveLength(0);
      expect(committed).toBe(0);
    } finally {
      vi.restoreAllMocks();
    }
  });

  it.each(["actor", "request", "payload", "signature"] as const)(
    "rejects changed %s before disclosing a receipt",
    async (change) => {
      const cmd = command();
      seed(cmd);
      let token = tokenFor(cmd);
      let input = cmd;
      if (change === "actor") stub.actor = OTHER;
      if (change === "request") input = { ...cmd, request_id: OTHER };
      if (change === "payload") input = command("create", { ...config, name: "Changed input" });
      if (change === "signature") token = token.slice(0, -1) + (token.endsWith("0") ? "1" : "0");
      expect((await run(input, token)).isError).toBe(true);
      expect(stub.rpc).not.toHaveBeenCalled();
      expect(stub.insert).not.toHaveBeenCalled();
    },
  );

  it("denies a revoked admin before verification or any backend read", async () => {
    const cmd = command();
    const token = tokenFor(cmd);
    stub.allowed = false;
    expect((await run(cmd, token)).isError).toBe(true);
    expect(stub.rpc).not.toHaveBeenCalled();
    expect(stub.insert).not.toHaveBeenCalled();
  });

  it("requires the signing service for recovery too", async () => {
    const cmd = command();
    seed(cmd);
    const token = tokenFor(cmd);
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    expect(errorCode(await run(cmd, token))).toBe("confirm_token_unavailable");
    expect(stub.rpc).not.toHaveBeenCalled();
  });

  it.each([
    "create",
    "edit",
    "activate",
    "pause",
    "test",
    "retry",
    "cancel",
    "acknowledge",
    "budget",
  ] as const)("validates a saved %s receipt without another write", async (op) => {
    const cmd = command(op);
    seed(cmd);
    expect(saved(await run(cmd, tokenFor(cmd)))?.receipt).toEqual(resultFor(cmd));
    expect(stub.insert).not.toHaveBeenCalled();
    expect(mutationCalls()).toHaveLength(0);
  });

  it.each([
    ["create", "name", "Different saved config"],
    ["create", "actions", ["inventory_snapshot"]],
    ["edit", "version", 9],
    ["activate", "id", OTHER],
    ["pause", "state", "active"],
    ["test", "product_id", OTHER],
    ["test", "workflow_version", 9],
    ["retry", "retry_of", OTHER],
    ["cancel", "id", OTHER],
    ["acknowledge", "acknowledged_at", null],
    ["budget", "daily_attempt_limit", 90],
  ] as const)(
    "rejects a %s receipt with mismatched %s even for a fresh valid token",
    async (op, field, value) => {
      const cmd = command(op);
      seed(cmd, { ...resultFor(cmd), [field]: value });
      expect(errorCode(await run(cmd, tokenFor(cmd)))).toBe("idempotency_conflict");
      expect(stub.insert).not.toHaveBeenCalled();
      expect(mutationCalls()).toHaveLength(0);
    },
  );

  it.each(["request_id", "operation"] as const)(
    "rejects a mismatched recorded %s envelope",
    async (field) => {
      const cmd = command();
      const row = seed(cmd);
      if (field === "request_id") row.request_id = OTHER;
      else row.operation = "edit";
      expect(errorCode(await run(cmd, tokenFor(cmd)))).toBe("idempotency_conflict");
      expect(stub.insert).not.toHaveBeenCalled();
    },
  );

  it.each([
    { label: "null", value: null },
    { label: "boolean", value: true },
    { label: "array", value: [] },
    { label: "injected absence", value: { state: "not_found", injected: true } },
    {
      label: "incomplete result",
      value: {
        state: "recorded",
        request_id: REQUEST,
        operation: "create",
        receipt: { id: "job", state: "draft" },
      },
    },
  ])("refuses malformed $label receipt before spending a nonce", async ({ value }) => {
    const cmd = command();
    stub.rpc.mockResolvedValue({ data: value, error: null });
    expect(errorCode(await run(cmd, tokenFor(cmd)))).toBe("workflow_receipt_unavailable");
    expect(stub.insert).not.toHaveBeenCalled();
    expect(mutationCalls()).toHaveLength(0);
  });

  it.each(["error", "throw"] as const)(
    "receipt read %s remains unavailable, not absence",
    async (failure) => {
      const cmd = command();
      if (failure === "throw") stub.rpc.mockRejectedValue(new Error("private fixture detail"));
      else stub.rpc.mockResolvedValue({ data: null, error: { message: "private fixture detail" } });
      const result = await run(cmd, tokenFor(cmd));
      expect(errorCode(result)).toBe("workflow_receipt_unavailable");
      expect(JSON.stringify(result)).not.toContain("private fixture detail");
      expect(stub.insert).not.toHaveBeenCalled();
    },
  );

  it("strips unrelated private fields from a validated saved result", async () => {
    const cmd = command();
    seed(cmd, { ...resultFor(cmd), actor: ADMIN, private_debug: "not part of receipt contract" });
    const result = await run(cmd, tokenFor(cmd));
    expect(saved(result)?.receipt).toEqual(resultFor(cmd));
    expect(JSON.stringify(result)).not.toContain("private_debug");
    expect(saved(result)?.receipt).not.toHaveProperty("actor");
  });

  it("does not turn malformed successful mutation output into a success claim", async () => {
    const cmd = command();
    stub.rpc.mockImplementation(async (_name, args) =>
      args.p_op === "receipt"
        ? { data: records.get(keyFor(ADMIN, REQUEST)) ?? { state: "not_found" }, error: null }
        : { data: seed(cmd, { id: WORKFLOW, state: "draft" }).receipt, error: null },
    );
    expect(errorCode(await run(cmd, tokenFor(cmd)))).toBe("workflow_receipt_unavailable");
    expect(stub.insert).toHaveBeenCalledTimes(1);
    expect(mutationCalls()).toHaveLength(1);
  });
});
