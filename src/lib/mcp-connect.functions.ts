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

    // auth schema is not in generated Database types; cast to a permissive shape.
    const adminAny = supabaseAdmin as unknown as {
      schema: (s: string) => {
        from: (t: string) => {
          select: (c: string) => {
            eq: (
              c: string,
              v: unknown,
            ) => {
              is: (
                c: string,
                v: unknown,
              ) => Promise<{ data: Array<Record<string, unknown>> | null; error: unknown }>;
            };
          };
          update: (v: Record<string, unknown>) => {
            eq: (
              c: string,
              v: unknown,
            ) => {
              is: (
                c: string,
                v: unknown,
              ) => {
                select: (c: string) => Promise<{
                  data: Array<{ id: string }> | null;
                  error: { message: string } | null;
                }>;
              };
            };
          };
        };
      };
    };

    const { data: consents } = await adminAny
      .schema("auth")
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

    const activeClients = (consents ?? []).map((c) => ({
      client_id: String(c.client_id ?? ""),
      granted_at: (c.granted_at as string | null) ?? null,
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

    const adminAny = supabaseAdmin as unknown as {
      schema: (s: string) => {
        from: (t: string) => {
          update: (v: Record<string, unknown>) => {
            eq: (
              c: string,
              v: unknown,
            ) => {
              is: (
                c: string,
                v: unknown,
              ) => {
                select: (c: string) => Promise<{
                  data: Array<{ id: string }> | null;
                  error: { message: string } | null;
                }>;
              };
            };
          };
        };
      };
    };

    const { data, error } = await adminAny
      .schema("auth")
      .from("oauth_consents")
      .update({ revoked_at: new Date().toISOString() })
      .eq("user_id", uid)
      .is("revoked_at", null)
      .select("id");

    if (error) throw new Error(error.message);
    return { revoked: data?.length ?? 0 };
  });
