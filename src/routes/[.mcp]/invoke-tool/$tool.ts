// Owned role-filtered companion endpoint.
import { createFileRoute } from "@tanstack/react-router";
import { merchantMcpTransport } from "../../../lib/mcp/transport.server";
export const Route = createFileRoute("/.mcp/invoke-tool/$tool")({
  server: { handlers: { ANY: merchantMcpTransport.invoke } },
});
