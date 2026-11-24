/**
 * D9 — the MCP SDK answers a schema-invalid tools/call with an isError result whose text is
 * "MCP error -32602: Input validation error: Invalid arguments for tool X: [zod issues JSON]".
 * The contract is `[code] tool: message — hint`, so the route normalises that one case.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { normalizeMcpToolErrorResponse } from "@/lib/mcp/_protocol-errors";

const SDK_VALIDATION_TEXT =
  'MCP error -32602: Input validation error: Invalid arguments for tool echo: [\n  {\n    "code": "invalid_type",\n    "expected": "string",\n    "received": "undefined",\n    "path": [\n      "text"\n    ],\n    "message": "Invalid input: expected string, received undefined"\n  }\n]';

function sseResponse(messages: unknown[], request: Request): Response {
  const body = messages.map((m) => `event: message\ndata: ${JSON.stringify(m)}\n\n`).join("");
  return new Response(body, {
    status: 200,
    headers: { "Content-Type": "text/event-stream", "Mcp-Protocol-Version": "2025-06-18" },
  });
}

function postRequest(): Request {
  return new Request("https://ilwirsports.app/mcp", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "echo", arguments: {} } }),
  });
}

describe("D9 protocol normalisation of SDK input-validation errors", () => {
  it("rewrites the SDK validation text to [invalid_input] tool: detail — hint, keeping isError and HTTP 200", async () => {
    const request = postRequest();
    const original = sseResponse(
      [{ jsonrpc: "2.0", id: 2, result: { content: [{ type: "text", text: SDK_VALIDATION_TEXT }], isError: true } }],
      request,
    );
    const out = await normalizeMcpToolErrorResponse(request, original);
    expect(out.status).toBe(200);
    const body = await out.text();
    const data = JSON.parse(body.split("data: ")[1].split("\n")[0]) as {
      id: number;
      result: { isError: boolean; content: Array<{ text: string }>; structuredContent: { error: { code: string } } };
    };
    expect(data.id).toBe(2);
    expect(data.result.isError).toBe(true);
    expect(data.result.content[0].text).toMatch(
      /^\[invalid_input\] echo: text: Invalid input: expected string, received undefined — Check the tool's input schema/,
    );
    expect(data.result.structuredContent.error.code).toBe("invalid_input");
  });

  it("leaves successful and already-coded results untouched", async () => {
    const request = postRequest();
    const ok = { jsonrpc: "2.0", id: 3, result: { content: [{ type: "text", text: "hello" }] } };
    const coded = { jsonrpc: "2.0", id: 4, result: { content: [{ type: "text", text: "[not_found] x: gone" }], isError: true } };
    const out = await normalizeMcpToolErrorResponse(request, sseResponse([ok, coded], request));
    const body = await out.text();
    expect(body).toContain('"text":"hello"');
    expect(body).toContain("[not_found] x: gone");
    expect(body).not.toContain("invalid_input");
  });

  it("the /mcp request middleware is wired through the normaliser (source pin)", () => {
    const start = readFileSync("src/start.ts", "utf8");
    expect(start).toContain("merchantRoute(new URL(request.url).pathname)");
    expect(start).toContain("normalizeMcpToolErrorResponse(request, response)");
    expect(start).toContain("privateMerchantResponse");
    expect(start).toContain('merchantFailure(503,"merchant_transport_unavailable")');
    expect(readFileSync("src/routes/mcp.ts","utf8")).toContain("merchantMcpTransport.mcp");
    expect(readFileSync("src/routes/[.mcp]/list-tools.ts","utf8")).toContain("merchantMcpTransport.list");
    expect(readFileSync("src/routes/[.mcp]/invoke-tool/$tool.ts","utf8")).toContain("merchantMcpTransport.invoke");
    expect(readFileSync("vite.config.ts","utf8")).toContain('routesDir: ".lovable/mcp/sdk-generated-routes"');
  });

  it("runs the installed Start request middleware with its real next() result shape", async () => {
    vi.doMock("@/lib/error-capture", () => ({}));
    vi.doMock("@/lib/tanstack-version-check", () => ({}));
    vi.doMock("@/integrations/supabase/server-fn-headers", () => ({ attachSupabaseAuthHeader: {} }));
    try {
      const { startInstance } = await import("@/start");
      const options = await startInstance.getOptions();
      const middleware = options.requestMiddleware?.[0] as unknown as {
        options: { server: (args: {request: Request; next: () => Promise<{request:Request;pathname:string;context:object;response:Response}>}) =>
          Promise<{request:Request;pathname:string;context:object;response:Response}> }
      };
      const request = postRequest();
      const context = { trace: "preserved" };
      const original = sseResponse([{ jsonrpc: "2.0", id: 2, result: {
        content: [{ type: "text", text: SDK_VALIDATION_TEXT }], isError: true,
      } }], request);
      const result = await middleware.options.server({
        request, next: async () => ({ request, pathname: "/mcp", context, response: original }),
      });
      expect(result.context).toBe(context);
      expect(result.request).toBe(request);
      expect(result.response.headers.get("cache-control")).toBe("no-store");
      expect(result.response.headers.get("vary")).toContain("Authorization");
      expect(await result.response.text()).toContain("[invalid_input]");
    } finally {
      vi.doUnmock("@/lib/error-capture");
      vi.doUnmock("@/lib/tanstack-version-check");
      vi.doUnmock("@/integrations/supabase/server-fn-headers");
    }
  });

  it("does not buffer non-POST responses (GET SSE streams stay live)", async () => {
    const get = new Request("https://ilwirsports.app/mcp", { method: "GET" });
    const res = new Response("data: ping\n\n", { headers: { "Content-Type": "text/event-stream" } });
    const out = await normalizeMcpToolErrorResponse(get, res);
    expect(out).toBe(res);
  });
});
