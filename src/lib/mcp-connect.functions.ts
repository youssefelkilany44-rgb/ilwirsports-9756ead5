import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type McpConnectionStatus = {
  connected: boolean;
  consents: number;
  lastToolCallAt: string | null;
  activeClients: Array<{ client_id: string; granted_at: string | null }>;
};

export const getMcpConnectionStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<McpConnectionStatus> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const uid = context.userId;

    const { data: consents } = await supabaseAdmin
      .schema("auth" as never)
      .from("oauth_consents")
      .select("client_id, granted_at, revoked_at")
      .eq("user_id", uid)
      .is("revoked_at", null);

    const { data: recent } = await supabaseAdmin
      .from("mcp_tool_calls")
      .select("created_at")
      .eq("user_id", uid)
      .order("created_at", { ascending: false })
      .limit(1);

    const activeClients = (consents ?? []).map((c: { client_id: string; granted_at: string | null }) => ({
      client_id: c.client_id,
      granted_at: c.granted_at,
    }));

    return {
      connected: activeClients.length > 0,
      consents: activeClients.length,
      lastToolCallAt: recent?.[0]?.created_at ?? null,
      activeClients,
    };
  });

export const disconnectMcp = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ revoked: number }> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const uid = context.userId;

    const { data, error } = await supabaseAdmin
      .schema("auth" as never)
      .from("oauth_consents")
      .update({ revoked_at: new Date().toISOString() })
      .eq("user_id", uid)
      .is("revoked_at", null)
      .select("id");

    if (error) throw new Error(error.message);
    return { revoked: data?.length ?? 0 };
  });
