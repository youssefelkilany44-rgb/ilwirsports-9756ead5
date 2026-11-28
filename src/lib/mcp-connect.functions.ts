import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { createOAuthGrantApi } from "./mcp-oauth-grants.server";

export type McpConnectionStatus = {
  /** A durable consent exists, not proof that a particular MCP client works. */
  connected: boolean;
  consents: number;
  lastToolCallAt: string | null;
  activeClients: Array<{ client_id: string; granted_at: string | null }>;
};

function grantApi(claims: Record<string, unknown>) {
  // Grant management is for the account owner, not a delegated OAuth client.
  if (claims.client_id || claims.oauth_client_id) throw new Error("Manage authorization from your ILWIR account.");
  return createOAuthGrantApi({
    issuer: process.env.SUPABASE_URL ?? "",
    apiKey: process.env.SUPABASE_PUBLISHABLE_KEY ?? "",
    authorization: getRequest()?.headers.get("authorization") ?? "",
  });
}

export const getMcpConnectionStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<McpConnectionStatus> => {
    const activeClients = await grantApi(context.claims).list();
    // Historical activity is supplementary, not the authority for grants.
    let lastToolCallAt: string | null = null;
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data } = await supabaseAdmin.from("mcp_tool_calls").select("created_at")
        .eq("user_id", context.userId).order("created_at", { ascending: false }).limit(1);
      lastToolCallAt = data?.[0]?.created_at ?? null;
    } catch { /* grant status is still authoritative */ }
    return { connected: activeClients.length > 0, consents: activeClients.length, lastToolCallAt, activeClients };
  });

export const disconnectMcp = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ revoked: number }> => {
    // Auth revokes consent and associated sessions/refresh credentials together.
    return { revoked: await grantApi(context.claims).revokeAll() };
  });