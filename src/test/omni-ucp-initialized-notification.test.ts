import { beforeEach, describe, expect, it, vi } from "vitest";

type PostHandler = (context: { request: Request }) => Promise<Response>;
const boundary = vi.hoisted(() => ({
  post: undefined as PostHandler | undefined,
  from: vi.fn(() => {
    throw new Error("Unexpected shopper database operation");
  }),
  getPublicStoreClient: vi.fn(() => {
    throw new Error("Unexpected catalogue operation");
  }),
  getUser: vi.fn(),
  checkRateLimit: vi.fn(() => ({ ok: true, retryAfterMs: 0 })),
}));

// Capture the real HTTP callback; neither the RPC handler nor shopper tools are replaced.
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (config: { server: { handlers: { POST: PostHandler } } }) => {
    boundary.post = config.server.handlers.POST;
    return config;
  },
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: boundary.from, auth: { getUser: boundary.getUser } },
}));
vi.mock("@/lib/store-public-client.server", () => ({
  getPublicStoreClient: boundary.getPublicStoreClient,
}));
vi.mock("@/lib/rate-limit.server", () => ({ checkRateLimit: boundary.checkRateLimit }));

import { handleShopperRpc } from "@/lib/ucp/customer-mcp.server";
import "@/routes/api.ucp.mcp";

const initialized = { jsonrpc: "2.0", method: "notifications/initialized" };
const agentMeta = { "ucp-agent": { profile: "https://buyer.example/ucp/profile" } };

function expectNoShopperAccess() {
  expect(boundary.from).not.toHaveBeenCalled();
  expect(boundary.getPublicStoreClient).not.toHaveBeenCalled();
  expect(boundary.getUser).not.toHaveBeenCalled();
}

async function post(body: unknown) {
  if (!boundary.post) throw new Error("The actual UCP POST handler was not captured");
  return boundary.post({
    request: new Request("https://ilwirsports.app/api/ucp/mcp", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("UCP initialized notification at the actual RPC handler", () => {
  it.each([
    initialized,
    { ...initialized, params: {} },
    { ...initialized, params: { _meta: { "example/trace": "opaque" } } },
    // MCP Notification.params permits extension fields; none dispatch a tool.
    { ...initialized, params: { "example/extension": { enabled: true } } },
  ])("accepts the supported ID-less notification without an RPC response: %j", async (body) => {
    expect(await handleShopperRpc(body)).toBeNull();
    expectNoShopperAccess();
  });

  it.each([
    null,
    [],
    [initialized],
    {},
    { method: "notifications/initialized" },
    { ...initialized, jsonrpc: "1.0" },
    { ...initialized, method: "notifications/unknown" },
    { ...initialized, method: "notifications/initialized " },
    { ...initialized, params: null },
    { ...initialized, params: [] },
    { ...initialized, params: "ignored" },
    { ...initialized, params: { _meta: null } },
    { ...initialized, params: { _meta: [] } },
    { ...initialized, params: { _meta: "not-an-object" } },
    { ...initialized, unexpected: true },
    { ...initialized, id: undefined },
  ])("does not bypass envelope validation for a malformed message: %j", async (body) => {
    expect(await handleShopperRpc(body)).toMatchObject({
      jsonrpc: "2.0",
      id: null,
      error: { code: -32600 },
    });
    expectNoShopperAccess();
  });

  it.each([null, 0, "", 17, "request-17"])(
    "distinguishes explicit request ID %j from absence and echoes it on rejection",
    async (id) => {
      expect(await handleShopperRpc({ ...initialized, id })).toEqual({
        jsonrpc: "2.0",
        id,
        error: { code: -32600, message: "Initialized messages must be ID-less notifications." },
      });
      expectNoShopperAccess();
    },
  );

  it.each([
    "search_catalog",
    "create_cart",
    "get_cart",
    "update_cart",
    "cancel_cart",
    "create_checkout",
  ])("refuses an ID-less tools/call for %s before dispatch", async (name) => {
    expect(
      await handleShopperRpc({
        jsonrpc: "2.0",
        method: "tools/call",
        params: { name, arguments: {} },
      }),
    ).toMatchObject({ id: null, error: { code: -32600 } });
    expectNoShopperAccess();
  });

  it.each(["initialize", "ping", "tools/list"])(
    "keeps %s ID-required instead of creating a notification-shaped request",
    async (method) => {
      expect(await handleShopperRpc({ jsonrpc: "2.0", method })).toMatchObject({
        id: null,
        error: { code: -32600 },
      });
      expectNoShopperAccess();
    },
  );

  it.each([null, 0, "", 9, "request-9"])(
    "preserves existing request ID %j behavior",
    async (id) => {
      expect(await handleShopperRpc({ jsonrpc: "2.0", id, method: "ping" })).toEqual({
        jsonrpc: "2.0",
        id,
        result: {},
      });
      expect(await handleShopperRpc({ jsonrpc: "2.0", id, method: "unknown/method" })).toEqual({
        jsonrpc: "2.0",
        id,
        error: { code: -32601, message: "Method not found." },
      });
      expect(
        await handleShopperRpc({ jsonrpc: "2.0", id, method: "tools/call", params: {} }),
      ).toMatchObject({ id, error: { code: -32602 } });
      expectNoShopperAccess();
    },
  );

  it("preserves actual nonfinancial tool success and input-error envelopes", async () => {
    const request = { jsonrpc: "2.0", id: "policy", method: "tools/call" };
    expect(
      await handleShopperRpc({
        ...request,
        params: {
          name: "ask_business",
          arguments: { ask: { query: "Where are your published delivery terms?" } },
        },
      }),
    ).toMatchObject({
      id: "policy",
      result: {
        structuredContent: {
          sources: [
            { url: "https://ilwirsports.app/faq" },
            { url: "https://ilwirsports.app/shipping-returns" },
          ],
        },
      },
    });
    expect(
      await handleShopperRpc({
        ...request,
        params: {
          name: "ask_business",
          arguments: { ask: { query: "" } },
        },
      }),
    ).toMatchObject({
      id: "policy",
      result: {
        isError: true,
        structuredContent: {
          messages: [{ type: "error", code: "invalid_input", content: "Invalid tool arguments." }],
        },
      },
    });
    expectNoShopperAccess();
  });
});

describe("UCP initialized notification at the actual POST callback", () => {
  it("uses the existing 202/no-body route branch for an accepted notification", async () => {
    const response = await post(initialized);
    expect(response.status).toBe(202);
    expect(await response.text()).toBe("");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expectNoShopperAccess();
  });

  it("returns an ID-bearing error instead of silently swallowing an initialized request", async () => {
    const response = await post({ ...initialized, id: 0 });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ jsonrpc: "2.0", id: 0, error: { code: -32600 } });
    expect(response.headers.get("mcp-protocol-version")).toBe("2025-06-18");
    expectNoShopperAccess();
  });

  it("keeps ID-less tool calls behind the request validator even with valid discovery metadata", async () => {
    const response = await post({
      jsonrpc: "2.0",
      method: "tools/call",
      params: {
        name: "create_cart",
        arguments: { meta: agentMeta },
      },
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ id: null, error: { code: -32600 } });
    expectNoShopperAccess();
  });

  it("preserves ID zero and the published 13-tool discovery through the real standard adapter", async () => {
    const response = await post({ jsonrpc: "2.0", id: 0, method: "tools/list" });
    expect(response.status).toBe(200);
    const result: { id: number; result: { tools: Array<{ name: string }> } } =
      await response.json();
    expect(result.id).toBe(0);
    expect(result.result.tools.map((tool) => tool.name)).toEqual([
      "search_catalog",
      "lookup_catalog",
      "get_product",
      "create_cart",
      "get_cart",
      "update_cart",
      "cancel_cart",
      "create_checkout",
      "get_checkout",
      "get_order",
      "search_orders",
      "get_my_benefits",
      "ask_business",
    ]);
    expectNoShopperAccess();
  });
});
