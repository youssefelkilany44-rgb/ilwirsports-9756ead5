// Owned merchant endpoint. SDK extraction templates are outside src/routes.
import { createFileRoute } from "@tanstack/react-router";
import { merchantMcpTransport } from "../lib/mcp/transport.server";
export const Route = createFileRoute("/mcp")({
  server: { handlers: { ANY: merchantMcpTransport.mcp } },
});
