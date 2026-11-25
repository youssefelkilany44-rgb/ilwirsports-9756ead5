// @vitest-environment node
import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import { defineMcp } from "@lovable.dev/mcp-js";
import { createMcpProtocolHandler } from "@lovable.dev/mcp-js/protocols/mcp";
import { createTanStackMcpHandler } from "@lovable.dev/mcp-js/stacks/tanstack";

/** Package mechanism proof only. The authenticated production route is covered
 * separately by omni-mcp-native-surfaces.test.ts with actual signed SDK JWTs.
 */
type Options = NonNullable<Parameters<typeof createMcpProtocolHandler>[1]>;
type Configure = NonNullable<Options["configureServer"]>;
type Handler = (request: Request) => Promise<Response>;
type Server = Parameters<Configure>[0];
const loadCommonJs = createRequire(import.meta.url);
const commonProtocol = loadCommonJs(
  "@lovable.dev/mcp-js/protocols/mcp",
) as typeof import("@lovable.dev/mcp-js/protocols/mcp");
const commonTanStack = loadCommonJs(
  "@lovable.dev/mcp-js/stacks/tanstack",
) as typeof import("@lovable.dev/mcp-js/stacks/tanstack");
const definition = defineMcp({
  name: "native-hook-package-fixture",
  title: "Native hook package fixture",
  version: "1.0.0",
  instructions: "Isolated package export checks, with no configured authentication.",
  metrics: false,
  tools: [],
});
const entries: Array<{ name: string; create: (options: Options) => Handler }> = [
  {
    name: "ESM protocol export",
    create: (options) => createMcpProtocolHandler(definition, options),
  },
  {
    name: "ESM TanStack export",
    create: (options) => {
      const handler = createTanStackMcpHandler(definition, options);
      return (request) => handler({ request });
    },
  },
  {
    name: "CommonJS protocol export",
    create: (options) => commonProtocol.createMcpProtocolHandler(definition, options),
  },
  {
    name: "CommonJS TanStack export",
    create: (options) => {
      const handler = commonTanStack.createTanStackMcpHandler(definition, options);
      return (request) => handler({ request });
    },
  },
];
const URI = "ilwir-test://fixture/native";
const PROMPT = "native_hook_fixture";
const TEXT = "Native SDK fixture content";
function request(method: string, params: unknown) {
  return new Request("https://native-fixture.invalid/mcp", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-protocol-version": "2025-06-18",
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
}
async function result(response: Response) {
  const raw = await response.text();
  expect(response.status, raw).toBe(200);
  const event = raw.split(/\r?\n/).find((line) => line.startsWith("data:"));
  const body = JSON.parse(event ? event.slice(5).trim() : raw) as {
    result?: {
      capabilities?: {
        resources?: { subscribe?: boolean; listChanged?: boolean };
        prompts?: { listChanged?: boolean };
      };
      contents?: Array<{ uri: string; text: string }>;
      messages?: Array<{ content: { text?: string } }>;
    };
    error?: unknown;
  };
  expect(body.error).toBeUndefined();
  return body.result;
}

describe("installed native hook in public ESM and CommonJS exports", () => {
  it.each(entries)("awaits registration before connection through $name", async ({ create }) => {
    let enter: (server: Server) => void = () => {};
    let release: () => void = () => {};
    const entered = new Promise<Server>((resolve) => {
      enter = resolve;
    });
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    const instances: Array<Parameters<Configure>> = [];
    const handler = create({
      resourcePath: "/mcp",
      configureServer: async (server, ctx) => {
        instances.push([server, ctx]);
        expect(ctx.isAuthenticated()).toBe(false);
        enter(server);
        await released;
        server.registerResource("native_fixture", URI, { mimeType: "text/plain" }, () => ({
          contents: [{ uri: URI, mimeType: "text/plain", text: TEXT }],
        }));
        server.registerPrompt(PROMPT, { description: "Static native fixture" }, () => ({
          messages: [{ role: "user", content: { type: "text", text: TEXT } }],
        }));
        server.server.registerCapabilities({
          resources: { subscribe: false, listChanged: false },
          prompts: { listChanged: false },
        });
      },
    });
    const pending = handler(
      request("initialize", {
        protocolVersion: "2025-06-18",
        capabilities: {},
        clientInfo: { name: "package-export-test", version: "1.0.0" },
      }),
    );
    const configuring = await entered;
    // A missing await in the package hook would already connect the server
    // while the registration promise is still gated here.
    expect(configuring.isConnected()).toBe(false);
    release();
    const initialized = await result(await pending);
    expect(initialized?.capabilities?.resources).toEqual({ subscribe: false, listChanged: false });
    expect(initialized?.capabilities?.prompts).toEqual({ listChanged: false });
    const resource = await result(await handler(request("resources/read", { uri: URI })));
    expect(resource?.contents?.[0]).toMatchObject({ uri: URI, text: TEXT });
    const prompt = await result(await handler(request("prompts/get", { name: PROMPT })));
    expect(prompt?.messages?.[0].content.text).toBe(TEXT);
    expect(instances).toHaveLength(3);
    expect(new Set(instances.map(([server]) => server)).size).toBe(3);
    expect(new Set(instances.map(([, ctx]) => ctx)).size).toBe(3);
  });
});
