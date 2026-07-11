/**
 * Canonical MCP server URL used by ChatGPT/Claude connectors.
 *
 * We always advertise the branded production URL so users pasting from any
 * preview/lovable subdomain still end up connecting to the real server.
 */
export const MCP_SERVER_ORIGIN = "https://ilwirsports.app" as const;
export const MCP_SERVER_URL = `${MCP_SERVER_ORIGIN}/mcp` as const;
