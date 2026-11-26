/**
 * D9 — every registered MCP tool, given bad input, must answer with a
 * tool result (never a JSON-RPC protocol error, never a thrown transport error)
 * whose `isError` is true and whose text starts with `[code] `.
 *
 * Two paths are covered because a bad call can fail in either place:
 *  1. Schema validation, done by the MCP SDK before the handler runs. The SDK
 *     raises McpError(InvalidParams) for that, so the client sees a JSON-RPC
 *     error instead of a tool result (the in-memory SDK test below).
 *  2. The handler itself, through `wrapTool` (src/lib/mcp/_telemetry.ts).
 *
 * The SDK path mirrors `adaptToolToSdkCallback` in the installed mcp-js package.
 * The control test checks the installed package against bun.lock, the lockfile Lovable builds
 * with (`bun install --frozen-lockfile`), so drift from that lock fails loudly.
 *
 * Network is stubbed: the contract is about the answer shape, not about data.
 */
import { readFileSync } from "node:fs";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { ToolContext } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import mcp from "@/lib/mcp/index";
import { wrapTool } from "@/lib/mcp/_telemetry";
import { rewriteValidationMessage } from "@/lib/mcp/_protocol-errors";

const BAD_INPUT = { __bad_input: 42 };
const TOOL_ERROR_LINE = /^\[[a-z0-9_]+\] [a-z0-9_]+: .+ — .+$/;

const unauthenticatedCtx = {
  isAuthenticated: () => false,
  getUserId: () => null,
  getToken: () => "",
} as unknown as ToolContext;

type ToolLike = {
  name: string;
  inputSchema?: unknown;
  outputSchema?: unknown;
  title?: string;
  description?: string;
  annotations?: unknown;
  handler: (input: unknown, ctx: ToolContext) => unknown;
};

const tools = mcp.tools as unknown as ToolLike[];

describe("D9 MCP tool error contract", () => {
  beforeAll(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.reject(new Error("network disabled in MCP contract test"))),
    );
  });
  afterAll(() => {
    vi.unstubAllGlobals();
  });

  it("control: the runtime registry exactly matches the manifest and mcp-js matches bun.lock", () => {
    const manifest = JSON.parse(readFileSync(".lovable/mcp/manifest.json","utf8")) as {mcp:{tools:{name:string}[]}};
    const names=tools.map(tool=>tool.name).sort();
    const manifestNames=manifest.mcp.tools.map(tool=>tool.name).sort();
    expect(names.length).toBeGreaterThanOrEqual(150);
    expect(new Set(names).size).toBe(names.length);
    expect(names).toEqual(manifestNames);
    const pkg = JSON.parse(readFileSync("node_modules/@lovable.dev/mcp-js/package.json", "utf8")) as {
      version: string;
    };
    // Lovable installs with `bun install --frozen-lockfile`, so bun.lock is the authority. The npm
    // package-lock.json is not read here: it can lag bun.lock (it pinned 0.20.1 while bun.lock pins 0.20.0).
    const bunLock = readFileSync("bun.lock", "utf8");
    const locked = /"@lovable\.dev\/mcp-js": \["@lovable\.dev\/mcp-js@([^"]+)"/.exec(bunLock)?.[1];
    expect(locked).toBeTruthy();
    expect(pkg.version).toBe(locked);
  });

  it("handler path: every wrapped tool returns isError with a [code] prefix for inputs the SDK lets through", async () => {
    const failures: string[] = [];
    for (const tool of tools) {
      // The SDK validates arguments before the handler runs (protocol path below), so the handler
      // only ever sees inputs that pass the schema. Inputs it rejects are covered by the protocol path.
      const schema = z.object((tool.inputSchema ?? {}) as z.ZodRawShape);
      if (!schema.safeParse(BAD_INPUT).success) continue;
      const wrapped = wrapTool(tool as never) as unknown as ToolLike;
      let result: { isError?: boolean; content?: Array<{ text?: string }> } | undefined;
      try {
        result = (await wrapped.handler(BAD_INPUT, unauthenticatedCtx)) as typeof result;
      } catch (e) {
        failures.push(`${tool.name}: threw ${(e as Error).message}`);
        continue;
      }
      const text = result?.content?.[0]?.text ?? "";
      if (result?.isError !== true || !TOOL_ERROR_LINE.test(text)) {
        failures.push(`${tool.name}: isError=${String(result?.isError)} text=${JSON.stringify(text.slice(0, 120))}`);
      }
    }
    expect(failures).toEqual([]);
  });

  it("protocol path: a call with bad arguments is a tool result, never a JSON-RPC error", async () => {
    const server = new McpServer(
      { name: mcp.name, version: mcp.version, title: mcp.title },
      { instructions: mcp.instructions },
    );
    const register = (server.registerTool as any).bind(server) as (name: string, meta: unknown, cb: unknown) => void;
    for (const tool of tools) {
      const wrapped = wrapTool(tool as never) as unknown as ToolLike;
      // Bound through a loose reference: the SDK overload narrows the callback to `never`.
      register(
        wrapped.name,
        {
          title: wrapped.title,
          description: wrapped.description,
          inputSchema: wrapped.inputSchema as never,
          outputSchema: wrapped.outputSchema as never,
          annotations: wrapped.annotations as never,
        },
        async (first: unknown) => {
          const args = wrapped.inputSchema ? (first ?? {}) : {};
          const result = (await wrapped.handler(args, new ToolContext(undefined as never))) as {
            content?: unknown[];
            structuredContent?: unknown;
            isError?: boolean;
          };
          return { content: (result.content ?? []) as never, structuredContent: result.structuredContent as never, isError: result.isError };
        },
      );
    }
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await server.connect(serverTransport);
    const client = new Client({ name: "d9-contract", version: "1.0.0" });
    await client.connect(clientTransport);

    const failures: string[] = [];
    for (const tool of tools) {
      try {
        const raw = (await client.callTool({ name: tool.name, arguments: BAD_INPUT })) as {
          isError?: boolean;
          content?: Array<{ text?: string }>;
        };
        // The route applies the same rewrite to the HTTP body (src/lib/mcp/_protocol-errors.ts).
        const rewritten = rewriteValidationMessage({ jsonrpc: "2.0", id: 0, result: raw }) as
          | { result: typeof raw }
          | null;
        const res = rewritten ? rewritten.result : raw;
        const text = res.content?.[0]?.text ?? "";
        if (res.isError !== true || !TOOL_ERROR_LINE.test(text)) {
          failures.push(`${tool.name}: isError=${String(res.isError)} text=${JSON.stringify(text.slice(0, 120))}`);
        }
      } catch (e) {
        failures.push(`${tool.name}: JSON-RPC error ${(e as Error).message.slice(0, 120)}`);
      }
    }
    await client.close();
    await server.close();
    expect(failures).toEqual([]);
  });
});
