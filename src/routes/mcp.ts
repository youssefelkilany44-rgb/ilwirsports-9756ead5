// Ownership taken (D9, 2026-10-20): the AUTO-GENERATED banner was removed so the Vite plugin leaves this file alone.
// Reason: the SDK answers schema-invalid tool calls with a non-[code] text; _protocol-errors.ts rewrites it.
// route: /mcp

import { createFileRoute } from "@tanstack/react-router";

import { createTanStackMcpHandler } from "@lovable.dev/mcp-js/stacks/tanstack";

import mcp from "../lib/mcp/index";
import { normalizeMcpToolErrorResponse } from "../lib/mcp/_protocol-errors";

const mcpHandler = createTanStackMcpHandler(mcp, { resourcePath: "/mcp", metadataPath: "/.well-known/oauth-protected-resource", trustForwardedHost: true });

export const Route = createFileRoute("/mcp")({
  server: {
    handlers: {
      ANY: async (ctx) => normalizeMcpToolErrorResponse(ctx.request, await mcpHandler(ctx)),
    },
  },
});
