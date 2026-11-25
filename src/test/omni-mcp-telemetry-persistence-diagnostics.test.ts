// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineMcp, defineTool, type ToolContext } from "@lovable.dev/mcp-js";
import { createTanStackMcpHandler } from "@lovable.dev/mcp-js/stacks/tanstack";
import { z } from "zod";
import { normalizeIsErrorResult, wrapTool } from "@/lib/mcp/_telemetry";

const db = vi.hoisted(() => ({ create: vi.fn(), from: vi.fn(), insert: vi.fn() }));
vi.mock("@supabase/supabase-js", () => ({
  createClient: (...args: unknown[]) => db.create(...args),
}));

const EVENT = "[ilwir-mcp] telemetry_write_failed";
const PRIVATE = "Bearer PRIVATE_TOKEN person@example.invalid https://private.invalid/provider";
const KEY = "synthetic-telemetry-diagnostic-key-never-a-live-secret";
const USER = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
type Result = {
  content: Array<{ type: "text"; text: string }>;
  structuredContent: Record<string, unknown>;
  isError?: boolean;
};
const SUCCESS: Result = {
  content: [{ type: "text", text: "Visible success" }],
  structuredContent: { result: { ok: true } },
};
const FAILURE: Result = {
  content: [{ type: "text", text: "[not_found] Synthetic record not found." }],
  structuredContent: { error: { code: "not_found", message: "Synthetic record not found." } },
  isError: true,
};
const ctx = {
  isAuthenticated: () => true,
  getUserId: () => USER,
  getToken: () => "synthetic-token",
  getClientId: () => "synthetic-client",
  getClaims: () => ({ sub: USER }),
} as unknown as ToolContext;
let sequence = 0;
function makeTool(result: Result = SUCCESS) {
  const original = vi.fn(async () => result);
  const tool = wrapTool(
    defineTool({
      name: "telemetry_persistence_test_" + sequence++,
      title: "Synthetic diagnostic test",
      description: "Tests telemetry failures without a business or network operation.",
      inputSchema: { reason: z.string().optional() },
      annotations: { readOnlyHint: true },
      handler: original,
    }),
  );
  return { tool, original };
}
function expectDiagnostic(failure: string) {
  expect(console.warn).toHaveBeenCalledTimes(1);
  expect(console.warn).toHaveBeenCalledWith(EVENT, { stage: "mcp_tool_calls_insert", failure });
  const serialized = JSON.stringify(vi.mocked(console.warn).mock.calls);
  for (const privateValue of [
    PRIVATE,
    KEY,
    USER,
    "PRIVATE_TOKEN",
    "synthetic-token",
    "synthetic-client",
    "42501",
    "private_table",
  ]) {
    expect(serialized).not.toContain(privateValue);
  }
}
beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.stubEnv("SUPABASE_URL", "https://synthetic.invalid");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", KEY);
  db.create.mockReturnValue({ from: db.from });
  db.from.mockReturnValue({ insert: db.insert });
  db.insert.mockResolvedValue({ data: null, error: null });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("real tool wrapper telemetry persistence diagnostics", () => {
  it("does not emit a failure event for a successful insert and preserves the exact tool result", async () => {
    const { tool, original } = makeTool();
    expect(await tool.handler({ reason: PRIVATE }, ctx)).toBe(SUCCESS);
    expect(original).toHaveBeenCalledTimes(1);
    expect(db.from).toHaveBeenCalledWith("mcp_tool_calls");
    expect(db.insert).toHaveBeenCalledTimes(1);
    expect(console.warn).not.toHaveBeenCalled();
  });

  it("reports a resolved insert error without exposing its row or driver details", async () => {
    db.insert.mockResolvedValue({
      data: { private_table: PRIVATE },
      error: { code: "42501", message: PRIVATE, details: PRIVATE },
    });
    const { tool, original } = makeTool();
    expect(await tool.handler({ reason: PRIVATE }, ctx)).toBe(SUCCESS);
    expect(original).toHaveBeenCalledTimes(1);
    expectDiagnostic("insert_error");
  });

  it.each([
    undefined,
    null,
    [],
    PRIVATE,
    {},
    { error: undefined },
    { error: false },
    { error: "" },
  ])("reports malformed persistence receipt %j without changing the response", async (receipt) => {
    db.insert.mockResolvedValue(receipt);
    const { tool } = makeTool();
    expect(await tool.handler({ reason: PRIVATE }, ctx)).toBe(SUCCESS);
    expectDiagnostic("invalid_receipt");
  });

  it.each([new Error(PRIVATE), PRIVATE])(
    "reports a thrown persistence failure without leaking it",
    async (thrown) => {
      db.insert.mockRejectedValue(thrown);
      const { tool } = makeTool();
      expect(await tool.handler({ reason: PRIVATE }, ctx)).toBe(SUCCESS);
      expectDiagnostic("exception");
    },
  );

  it("also contains service-client construction failures", async () => {
    db.create.mockImplementation(() => {
      throw new Error(PRIVATE);
    });
    const { tool } = makeTool();
    expect(await tool.handler({ reason: undefined }, ctx)).toBe(SUCCESS);
    expect(db.insert).not.toHaveBeenCalled();
    expectDiagnostic("exception");
  });

  it.each(["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"])(
    "distinguishes missing %s without printing credentials",
    async (variable) => {
      vi.stubEnv(variable, "");
      const { tool } = makeTool();
      expect(await tool.handler({ reason: undefined }, ctx)).toBe(SUCCESS);
      expect(db.create).not.toHaveBeenCalled();
      expectDiagnostic("not_configured");
    },
  );

  it("preserves the business error classification when its audit insert fails", async () => {
    db.insert.mockResolvedValue({ error: { message: PRIVATE } });
    const { tool } = makeTool(FAILURE);
    const result = await tool.handler({ reason: undefined }, ctx);
    expect(result).toEqual(normalizeIsErrorResult(FAILURE, tool.name));
    expect(result.isError).toBe(true);
    expectDiagnostic("insert_error");
  });

  it("preserves a thrown handler's error even when the audit write also throws", async () => {
    db.insert.mockRejectedValue(new Error(PRIVATE));
    const { tool, original } = makeTool();
    original.mockRejectedValue(new Error("Synthetic handler exception"));
    const result = await tool.handler({ reason: undefined }, ctx);
    expect(result.isError).toBe(true);
    expect(result.structuredContent?.error).toMatchObject({ code: "uncaught" });
    expectDiagnostic("exception");
  });

  it("does not let a failing diagnostic logger replace the original tool response", async () => {
    db.insert.mockRejectedValue(new Error(PRIVATE));
    vi.mocked(console.warn).mockImplementation(() => {
      throw new Error("Synthetic logger failure");
    });
    const { tool } = makeTool();
    expect(await tool.handler({ reason: undefined }, ctx)).toBe(SUCCESS);
    expect(console.warn).toHaveBeenCalledTimes(1);
  });

  it("reports deferred persistence failure through the existing waitUntil path after the tool returns", async () => {
    let resolveReceipt!: (value: unknown) => void;
    db.insert.mockReturnValue(
      new Promise((resolve) => {
        resolveReceipt = resolve;
      }),
    );
    const pending: Promise<unknown>[] = [];
    const backgroundCtx = {
      ...ctx,
      waitUntil: (promise: Promise<unknown>) => pending.push(promise),
    } as unknown as ToolContext;
    const { tool } = makeTool();
    expect(await tool.handler({ reason: undefined }, backgroundCtx)).toBe(SUCCESS);
    expect(pending).toHaveLength(1);
    expect(console.warn).not.toHaveBeenCalled();
    resolveReceipt({ error: { message: PRIVATE } });
    await Promise.all(pending);
    expectDiagnostic("insert_error");
  });

  it.each([false, true])(
    "preserves actual SDK serialization when isError=%s and persistence fails",
    async (isError) => {
      db.insert.mockResolvedValue({ error: { message: PRIVATE } });
      const { tool } = makeTool(isError ? FAILURE : SUCCESS);
      const route = createTanStackMcpHandler(
        defineMcp({
          name: "telemetry-persistence-sdk-test",
          title: "Telemetry persistence SDK test",
          version: "1.0.0",
          metrics: false,
          instructions: "Synthetic transport only; no live authentication or business call.",
          tools: [tool],
        }),
        { resourcePath: "/mcp" },
      );
      const response = await route({
        request: new Request("https://ilwirsports.app/mcp", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            accept: "application/json, text/event-stream",
            "mcp-protocol-version": "2025-06-18",
          },
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            method: "tools/call",
            params: { name: tool.name, arguments: {} },
          }),
        }),
      });
      expect(response.status).toBe(200);
      const raw = await response.text();
      const payload = JSON.parse(
        raw.startsWith("event:") || raw.startsWith("data:")
          ? raw
              .split("\n")
              .find((line) => line.startsWith("data:"))!
              .slice(5)
              .trim()
          : raw,
      );
      expect(payload.error).toBeUndefined();
      expect(payload.result.structuredContent).toEqual(
        isError
          ? normalizeIsErrorResult(FAILURE, tool.name).structuredContent
          : SUCCESS.structuredContent,
      );
      expect(payload.result.isError === true).toBe(isError);
      expect(raw).not.toContain(EVENT);
      expect(raw).not.toContain(PRIVATE);
      expectDiagnostic("insert_error");
    },
  );
});
