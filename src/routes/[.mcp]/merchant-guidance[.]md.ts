import { createFileRoute } from "@tanstack/react-router";
import { merchantMcpTransport } from "../../lib/mcp/transport.server";
export const Route=createFileRoute("/.mcp/merchant-guidance.md")({
  server:{handlers:{ANY:merchantMcpTransport.guidance}},
});